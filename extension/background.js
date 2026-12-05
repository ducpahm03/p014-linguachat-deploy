// LinguaChat Browser Extension — Background Service Worker (003-chrome-extension + 005-writing-copilot)
// Supports Guest Free MT (clients5 -> gtx -> mymemory) and Authenticated VIP AI Mode synced from Web App.

const DEFAULT_SESSION = {
  mode: 'guest',
  access_token: null,
  api_base_url: 'http://localhost:3000/api/v1',
  web_app_url: 'http://localhost:5173',
  user: null,
  synced_at: null,
};

const DEFAULT_PREFS = {
  enabled_global: true,
  disabled_hosts: [],
  target_lang: 'vi',
  translation_tier: 'auto_vip_or_free',
  layout: 'side-by-side',
  default_tone: 'fix_only',
  read_context: true,
};

async function getState() {
  const data = await chrome.storage.local.get(['session', 'prefs']);
  return {
    session: { ...DEFAULT_SESSION, ...(data.session || {}) },
    prefs: { ...DEFAULT_PREFS, ...(data.prefs || {}) },
  };
}

async function downgradeToGuest(reasonCode = 'UNAUTHORIZED') {
  const { session } = await getState();
  const nextSession = {
    ...session,
    mode: 'guest',
    access_token: null,
    user: null,
    last_error: reasonCode,
  };
  await chrome.storage.local.set({ session: nextSession });
  broadcastSessionUpdate(nextSession);
  return nextSession;
}

function broadcastSessionUpdate(session) {
  if (!chrome?.tabs?.query) return;
  chrome.tabs.query({}, (tabs) => {
    (tabs || []).forEach((tab) => {
      if (tab?.id) {
        try {
          chrome.tabs.sendMessage(tab.id, { type: 'LC_SESSION_UPDATED', session });
        } catch {}
      }
    });
  });
}

// ==================== Free MT Chain (Guest Mode & Fallback) ====================

async function translateBatchClients5(texts, targetLang) {
  const params = new URLSearchParams();
  texts.forEach((t) => params.append('q', t));
  const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(targetLang)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  if (!res.ok) throw new Error(`clients5 HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('clients5 unexpected payload');
  return data.map((item, idx) => {
    if (typeof item === 'string') return item;
    if (Array.isArray(item) && typeof item[0] === 'string') return item[0];
    return texts[idx];
  });
}

async function translateBatchGtx(texts, targetLang) {
  const SEP = '\n|||SEP|||\n';
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(texts.join(SEP))}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`gtx HTTP ${res.status}`);
  const data = await res.json();
  if (Array.isArray(data) && Array.isArray(data[0])) {
    const full = data[0].map((item) => item?.[0]).filter(Boolean).join('');
    const parts = full.split(/\s*\|\|\|SEP\|\|\|\s*/);
    if (parts.length === texts.length) return parts;
  }
  throw new Error('gtx split mismatch');
}

async function translateBatchMyMemory(texts, targetLang) {
  const results = [];
  for (const t of texts) {
    try {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(t)}&langpair=en|${encodeURIComponent(targetLang)}`;
      const res = await fetch(url);
      if (!res.ok) {
        results.push(t);
        continue;
      }
      const data = await res.json();
      results.push(data?.responseData?.translatedText || t);
    } catch {
      results.push(t);
    }
  }
  return results;
}

async function translateFreeChain(texts, targetLang, engineLabel = 'FREE_MT', sourceLabel = 'free_mt') {
  let translated;
  try {
    translated = await translateBatchClients5(texts, targetLang);
  } catch {
    try {
      translated = await translateBatchGtx(texts, targetLang);
    } catch {
      translated = await translateBatchMyMemory(texts, targetLang);
    }
  }
  return translated.map((text) => ({
    text,
    engine: engineLabel,
    source: sourceLabel,
    status: engineLabel === 'MT_FALLBACK' ? 'FALLBACK' : 'OK',
  }));
}

// ==================== Message Router ====================

async function handleMessage(request) {
  if (!request || !request.type) {
    return { success: false, error: 'Missing request type' };
  }

  if (request.type === 'OPEN_WEB_LOGIN') {
    const { session } = await getState();
    const webBase = (request.webAppUrl || session.web_app_url || DEFAULT_SESSION.web_app_url).replace(/\/+$/, '');
    const loginUrl = `${webBase}/?connect_extension=1`;
    await chrome.tabs.create({ url: loginUrl });
    return { success: true, url: loginUrl };
  }

  if (request.type === 'SAVE_EXTENSION_AUTH') {
    const { session, prefs } = await getState();
    const payload = request.payload || {};
    if (!payload.access_token || !payload.user) {
      return { success: false, error: 'Invalid auth payload' };
    }
    const nextSession = {
      mode: 'vip',
      access_token: payload.access_token,
      api_base_url: (payload.api_base_url || session.api_base_url || DEFAULT_SESSION.api_base_url).replace(/\/+$/, ''),
      web_app_url: (payload.web_app_url || session.web_app_url || DEFAULT_SESSION.web_app_url).replace(/\/+$/, ''),
      user: payload.user,
      synced_at: new Date().toISOString(),
      last_error: null,
    };
    const nextPrefs = payload.user.preferred_lang
      ? { ...prefs, target_lang: String(payload.user.preferred_lang).toLowerCase() }
      : prefs;
    await chrome.storage.local.set({ session: nextSession, prefs: nextPrefs });
    broadcastSessionUpdate(nextSession);
    return { success: true, session: nextSession };
  }

  if (request.type === 'LOGOUT_EXTENSION') {
    const next = await downgradeToGuest('LOGGED_OUT');
    return { success: true, session: next };
  }

  if (request.type === 'SYNC_SESSION') {
    const { session } = await getState();
    if (!session.access_token || session.mode !== 'vip') {
      return { success: false, code: 'GUEST', session };
    }
    try {
      const res = await fetch(`${session.api_base_url}/extension/session`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (res.status === 401 || res.status === 403) {
        const code = res.status === 403 ? 'LOCKED' : 'UNAUTHORIZED';
        const nextSession = await downgradeToGuest(code);
        return { success: false, code, session: nextSession };
      }
      if (!res.ok) {
        return { success: false, code: 'SYNC_ERROR', status: res.status };
      }
      const data = await res.json();
      const updated = {
        ...session,
        mode: 'vip',
        user: data.user,
        synced_at: new Date().toISOString(),
        last_error: null,
      };
      await chrome.storage.local.set({ session: updated });
      return { success: true, session: updated };
    } catch (err) {
      return { success: false, code: 'NETWORK_ERROR', error: err?.message || String(err) };
    }
  }

  if (request.type === 'TRANSLATE_BATCH') {
    const texts = Array.isArray(request.texts) ? request.texts : [];
    if (texts.length === 0) return { success: true, results: [] };

    const { session, prefs } = await getState();
    const targetLang = (request.targetLang || prefs.target_lang || 'vi').toLowerCase();
    const useVip = session.mode === 'vip' && Boolean(session.access_token) && prefs.translation_tier !== 'free_only';

    if (!useVip) {
      const results = await translateFreeChain(texts, targetLang, 'FREE_MT', 'free_mt');
      return { success: true, mode: 'guest', results };
    }

    try {
      const recentContext = prefs.read_context && Array.isArray(request.recentContext)
        ? request.recentContext.slice(-6).map((s) => String(s).slice(0, 400))
        : [];
      const res = await fetch(`${session.api_base_url}/extension/translate-batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          platform: request.platform || 'web',
          room_key: request.roomKey || 'default-room',
          target_lang: targetLang,
          recent_context: recentContext,
          items: texts.map((text, idx) => ({ id: String(idx), text })),
        }),
      });

      if (res.status === 401 || res.status === 403) {
        const code = res.status === 403 ? 'LOCKED' : 'UNAUTHORIZED';
        await downgradeToGuest(code);
        const results = await translateFreeChain(texts, targetLang, 'FREE_MT', 'free_mt');
        return { success: true, mode: 'guest', downgraded: code, results };
      }

      if (res.status === 402 || res.status === 429 || res.status >= 500 || !res.ok) {
        const results = await translateFreeChain(texts, targetLang, 'MT_FALLBACK', 'fallback');
        return { success: true, mode: 'vip_fallback', fallbackStatus: res.status, results };
      }

      const data = await res.json();
      const results = (data.results || []).map((item, idx) => ({
        text: item.translated_text || texts[idx],
        engine: item.engine || 'LLM',
        source: item.source || 'llm',
        detected_lang: item.detected_lang || 'auto',
        status: item.status || 'OK',
        glossary_terms: item.glossary_terms || [],
      }));
      return { success: true, mode: 'vip', results };
    } catch {
      const results = await translateFreeChain(texts, targetLang, 'MT_FALLBACK', 'fallback');
      return { success: true, mode: 'vip_fallback', results };
    }
  }

  if (request.type === 'HITL_OVERRIDE') {
    const { session } = await getState();
    if (session.mode !== 'vip' || !session.access_token) {
      return {
        success: false,
        code: 'VIP_REQUIRED',
        message: 'Tính năng VIP — Cần đăng nhập LinguaChat qua Web.',
      };
    }

    try {
      const res = await fetch(`${session.api_base_url}/extension/hitl-override`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(request.payload),
      });
      if (res.status === 401 || res.status === 403) {
        const code = res.status === 403 ? 'LOCKED' : 'UNAUTHORIZED';
        await downgradeToGuest(code);
        return { success: false, code, message: 'Phiên đăng nhập đã hết hạn hoặc tài khoản bị khóa.' };
      }
      if (!res.ok) {
        return { success: false, code: 'HITL_ERROR', status: res.status };
      }
      const data = await res.json();
      return { success: true, ...data };
    } catch (err) {
      return { success: false, code: 'NETWORK_ERROR', error: err?.message || String(err) };
    }
  }

  if (request.type === 'LC_WRITING_ASSIST') {
    return handleWritingAssistMessage(request.payload);
  }

  if (request.type === 'WRITING_ASSIST') {
    const { session, prefs } = await getState();
    if (session.mode !== 'vip' || !session.access_token) {
      return {
        success: false,
        code: 'VIP_REQUIRED',
        message: 'Tính năng VIP — Cần đăng nhập LinguaChat qua Web để dùng Writing Copilot.',
      };
    }

    const payload = { ...(request.payload || {}) };
    if (!prefs.read_context) {
      payload.recent_messages = [];
    }
    if (!payload.tone) {
      payload.tone = prefs.default_tone || 'fix_only';
    }

    try {
      const res = await fetch(`${session.api_base_url}/ai/writing-assist`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401 || res.status === 403) {
        const code = res.status === 403 ? 'LOCKED' : 'UNAUTHORIZED';
        await downgradeToGuest(code);
        return { success: false, code, message: 'Phiên đã hết hạn hoặc tài khoản bị khóa.' };
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          success: false,
          code: body.code || (res.status === 402 ? 'BUDGET_EXHAUSTED' : res.status === 429 ? 'RATE_LIMITED' : 'AI_UNAVAILABLE'),
          message: body.message || 'Không thể kết nối trợ lý soạn thảo.',
          status: res.status,
        };
      }
      return { success: true, data: body };
    } catch (err) {
      return { success: false, code: 'NETWORK_ERROR', message: err?.message || String(err) };
    }
  }

  return { success: false, error: `Unknown message type: ${request.type}` };
}

function normalizeBackendError(status, payload = {}) {
  const code = payload?.code;
  if (status === 401 || code === 'UNAUTHORIZED') {
    return {
      status: 401,
      code: 'UNAUTHORIZED',
      message: payload?.message || 'Phiên đăng nhập hết hạn. Vui lòng đăng nhập LinguaChat qua Web hoặc Popup Extension.',
    };
  }
  if (status === 403 && code === 'LOCKED') {
    return {
      status: 403,
      code: 'LOCKED',
      message: payload?.message || 'Tài khoản của bạn đã bị khóa (LOCKED). Vui lòng liên hệ Quản trị viên.',
    };
  }
  if (status === 403) {
    return {
      status: 403,
      code: code || 'FORBIDDEN',
      message: payload?.message || 'Bạn không có quyền truy cập tính năng này.',
    };
  }
  if (status === 402 || code === 'BUDGET_EXHAUSTED') {
    return {
      status: 402,
      code: 'BUDGET_EXHAUSTED',
      message: payload?.message || 'Ngân sách AI đã đạt giới hạn 50 USD. Không thể gọi thêm lượt AI trả phí.',
    };
  }
  if (status === 429 || code === 'RATE_LIMIT') {
    return {
      status: 429,
      code: 'RATE_LIMIT',
      message: payload?.message || 'Bạn thao tác quá nhanh (tối đa 15 lượt/phút). Vui lòng chờ giây lát rồi thử lại.',
    };
  }
  if (status === 503 || code === 'AI_UNAVAILABLE') {
    return {
      status: 503,
      code: 'AI_UNAVAILABLE',
      message: payload?.message || 'Dịch vụ trợ lý soạn thảo AI tạm thời không khả dụng. Câu nháp của bạn vẫn được giữ nguyên.',
    };
  }
  return {
    status: status || 500,
    code: code || 'NETWORK_ERROR',
    message: payload?.message || 'Không thể kết nối tới máy chủ LinguaChat. Câu nháp của bạn vẫn được giữ nguyên.',
  };
}

async function handleWritingAssistMessage(requestPayload, deps = {}) {
  const fetchFn = deps.fetchFn || globalThis.fetch;
  let token = '';
  let endpoint = 'http://localhost:3000/api/v1/ai/writing-assist';
  let nativeLang = requestPayload?.native_lang || 'vi';
  let defaultTone = 'fix_only';

  if (deps.getStorage) {
    const storage = (await deps.getStorage()) || {};
    token = storage.lc_token || storage.session?.access_token || '';
    const baseUrl = String(storage.lc_backend_url || 'http://localhost:3000').replace(/\/+$/, '');
    endpoint = baseUrl.endsWith('/api/v1') ? `${baseUrl}/ai/writing-assist` : `${baseUrl}/api/v1/ai/writing-assist`;
    nativeLang = requestPayload?.native_lang || storage.lc_user?.preferred_lang || storage.session?.user?.preferred_lang || 'vi';
    defaultTone = storage.lc_default_tone || storage.prefs?.default_tone || 'fix_only';
  } else {
    const { session, prefs } = await getState();
    const legacy = await new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        chrome.storage.local.get(['lc_token', 'lc_backend_url', 'lc_user', 'lc_default_tone'], (items) => resolve(items || {}));
      } else {
        resolve({});
      }
    });
    token = session?.access_token || legacy.lc_token || '';
    const apiBase = String(session?.api_base_url || legacy.lc_backend_url || 'http://localhost:3000/api/v1').replace(/\/+$/, '');
    endpoint = apiBase.endsWith('/api/v1') ? `${apiBase}/ai/writing-assist` : `${apiBase}/api/v1/ai/writing-assist`;
    nativeLang = requestPayload?.native_lang || session?.user?.preferred_lang || legacy.lc_user?.preferred_lang || 'vi';
    defaultTone = prefs?.default_tone || legacy.lc_default_tone || 'fix_only';
  }

  if (!token) {
    return {
      ok: false,
      error: normalizeBackendError(401, {
        code: 'UNAUTHORIZED',
        message: 'Bạn chưa đăng nhập LinguaChat trên Extension. Hãy mở Popup Extension để đăng nhập qua Web.',
      }),
    };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller ? setTimeout(() => controller.abort(), 15000) : null;
  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      ...(controller ? { signal: controller.signal } : {}),
      body: JSON.stringify({
        text: requestPayload.text,
        target_lang: requestPayload.target_lang,
        tone: requestPayload.tone || defaultTone,
        native_lang: nativeLang,
        recent_messages: Array.isArray(requestPayload.recent_messages) ? requestPayload.recent_messages : [],
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (!deps.getStorage && (res.status === 401 || (res.status === 403 && data?.code === 'LOCKED'))) {
        await downgradeToGuest(res.status === 403 ? 'LOCKED' : 'UNAUTHORIZED');
      }
      return { ok: false, error: normalizeBackendError(res.status, data) };
    }
    return { ok: true, data };
  } catch (err) {
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      error: normalizeBackendError(isAbort ? 504 : 0, {
        code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        message: isAbort
          ? 'Yêu cầu tới máy chủ AI quá thời gian chờ (15s). Vui lòng thử lại.'
          : 'Lỗi kết nối mạng tới LinguaChat Backend. Câu nháp của bạn vẫn được giữ nguyên.',
      }),
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

// ==================== 007 Image Translation (US2 — right-click "Dịch ảnh với LinguaChat") ====================
// contracts/image-translation-api.md §4–§6, research R7 (acquire image) / R8 (Guest free MT).

const IMAGE_MENU_ID = 'lc-translate-image';
const IMAGE_TARGET_LANGS = ['vi', 'en', 'ja'];
const GUEST_LOCKED_FEATURES = ['ai_context', 'glossary'];
const IMAGE_UNREADABLE_MESSAGE = 'Không thể đọc ảnh này trên trang hiện tại.';

function uuidv4() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Guest identity for the image quota (3 ảnh/phút/install_id) — generated once, kept in storage. */
async function getOrCreateInstallId() {
  const data = await chrome.storage.local.get(['install_id']);
  if (data.install_id) return data.install_id;
  const id = uuidv4();
  await chrome.storage.local.set({ install_id: id });
  return id;
}

function registerImageContextMenu() {
  if (!chrome?.contextMenus?.create) return;
  chrome.contextMenus.create({ id: IMAGE_MENU_ID, title: 'Dịch ảnh với LinguaChat', contexts: ['image'] }, () => {
    void chrome.runtime?.lastError; // "duplicate id" khi reload extension → bỏ qua
  });
}

function sendToTab(tabId, message, frameId) {
  return typeof frameId === 'number'
    ? chrome.tabs.sendMessage(tabId, message, { frameId })
    : chrome.tabs.sendMessage(tabId, message);
}

function base64ToBlob(base64, mimeType) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

/** R7 step 3: screenshot of the visible tab, cropped to the image rect (CSS px × devicePixelRatio). */
async function cropVisibleTab(windowId, rect, dpr) {
  const dataUrl = await chrome.tabs.captureVisibleTab(windowId ?? null, { format: 'png' });
  const shot = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(shot);
  const sx = Math.max(0, Math.round(rect.x * dpr));
  const sy = Math.max(0, Math.round(rect.y * dpr));
  const sw = Math.min(Math.round(rect.width * dpr), bitmap.width - sx);
  const sh = Math.min(Math.round(rect.height * dpr), bitmap.height - sy);
  if (!(sw > 0 && sh > 0)) throw new Error('image is not in the visible area');
  const canvas = new OffscreenCanvas(sw, sh);
  canvas.getContext('2d').drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvas.convertToBlob({ type: 'image/png' });
}

/**
 * R7: data:/blob: → content script reads it; http(s) → service-worker fetch (host_permissions, no cookies);
 * otherwise captureVisibleTab + crop. All failed → { ok: false } and the caller sends nothing to the API.
 */
async function acquireImage(srcUrl, tabId, { frameId, windowId } = {}) {
  const url = String(srcUrl || '');
  if (/^(data|blob):/i.test(url)) {
    try {
      const res = await sendToTab(tabId, { type: 'LC_IMAGE_READ_BLOB', src_url: url }, frameId);
      if (res?.ok && res.base64) return { ok: true, blob: base64ToBlob(res.base64, res.mime_type), via: 'page' };
    } catch {}
  }
  if (/^https?:/i.test(url)) {
    try {
      const res = await fetch(url, { credentials: 'omit' });
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0) return { ok: true, blob, via: 'fetch' };
      }
    } catch {}
  }
  try {
    const r = await sendToTab(tabId, { type: 'LC_IMAGE_ELEMENT_RECT', src_url: url }, frameId);
    if (r?.ok && r.rect) {
      const blob = await cropVisibleTab(windowId, r.rect, Number(r.dpr) || 1);
      return { ok: true, blob, via: 'capture' };
    }
  } catch {}
  return { ok: false, code: 'IMAGE_UNREADABLE', message: IMAGE_UNREADABLE_MESSAGE };
}

function imagePlatformFromUrl(pageUrl) {
  let host = '';
  try {
    host = new URL(pageUrl).hostname;
  } catch {}
  if (/(^|\.)(messenger|facebook)\.com$/.test(host)) return 'messenger';
  if (/(^|\.)zalo\.me$/.test(host)) return 'zalo';
  if (/(^|\.)discord\.com$/.test(host)) return 'discord';
  if (/(^|\.)telegram\.org$/.test(host)) return 'telegram';
  return 'web';
}

function imageTargetLang(prefs, session) {
  const candidates = [prefs?.target_lang, session?.user?.preferred_lang].map((l) => String(l || '').toLowerCase());
  return candidates.find((l) => IMAGE_TARGET_LANGS.includes(l)) || 'vi';
}

function normalizeImageError(status, body = {}, headers) {
  if (status === 429 || body?.code === 'RATE_LIMITED') {
    const fromHeader = Number(headers?.get?.('Retry-After'));
    const secs = Number(body?.retry_after_seconds) || (fromHeader > 0 ? fromHeader : 60);
    return {
      code: 'RATE_LIMITED',
      message: `Bạn đã dịch quá nhiều ảnh, vui lòng thử lại sau ${secs} giây.`,
      retry_after_seconds: secs,
    };
  }
  if (status === 503 || body?.code === 'OCR_UNAVAILABLE') {
    return { code: 'OCR_UNAVAILABLE', message: 'Dịch ảnh tạm thời không khả dụng, vui lòng thử lại sau.' };
  }
  if (status === 413 || body?.code === 'IMAGE_TOO_LARGE') {
    return { code: 'IMAGE_TOO_LARGE', message: 'Ảnh vượt quá 5 MB.' };
  }
  if (body?.code === 'INVALID_IMAGE') {
    return { code: 'INVALID_IMAGE', message: 'Ảnh hỏng hoặc không phải JPEG/PNG/WebP.' };
  }
  const n = normalizeBackendError(status, body);
  return { code: n.code, message: n.message };
}

async function postImageForTranslation({ session, guest, blob, targetLang, platform }) {
  const base = String(session.api_base_url || DEFAULT_SESSION.api_base_url).replace(/\/+$/, '');
  const ext = (String(blob.type).split('/')[1] || 'png').replace('jpeg', 'jpg');
  const form = new FormData();
  form.append('image', blob, `image.${ext}`);
  form.append('target_lang', targetLang);
  form.append('platform', platform);
  const headers = {};
  let url;
  if (guest) {
    url = `${base}/extension/guest/translate-image`;
    headers['X-LC-Install-Id'] = await getOrCreateInstallId();
  } else {
    url = `${base}/extension/translate-image`;
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  const res = await fetch(url, { method: 'POST', headers, body: form });
  const body = await res.json().catch(() => ({}));
  return { res, body };
}

/** Full flow for one right-clicked image; every outcome is reported to the tab (§6 messages). */
async function translateImageFromPage({ srcUrl, tabId, frameId, pageUrl, windowId }) {
  const requestId = uuidv4();
  const notify = (msg) =>
    Promise.resolve(sendToTab(tabId, { request_id: requestId, src_url: srcUrl, ...msg }, frameId)).catch(() => undefined);

  await notify({ type: 'LC_IMAGE_TRANSLATE_START' });
  const image = await acquireImage(srcUrl, tabId, { frameId, windowId });
  if (!image.ok) {
    await notify({ type: 'LC_IMAGE_TRANSLATE_ERROR', code: image.code, message: image.message });
    return { success: false, code: image.code };
  }

  const { session, prefs } = await getState();
  const targetLang = imageTargetLang(prefs, session);
  const platform = imagePlatformFromUrl(pageUrl);
  let guest = !(session.mode === 'vip' && session.access_token);
  try {
    let { res, body } = await postImageForTranslation({ session, guest, blob: image.blob, targetLang, platform });
    if (!guest && (res.status === 401 || (res.status === 403 && body?.code === 'LOCKED'))) {
      const nextSession = await downgradeToGuest(res.status === 403 ? 'LOCKED' : 'UNAUTHORIZED');
      guest = true;
      ({ res, body } = await postImageForTranslation({ session: nextSession, guest, blob: image.blob, targetLang, platform }));
    }
    if (!res.ok) {
      const err = normalizeImageError(res.status, body, res.headers);
      await notify({ type: 'LC_IMAGE_TRANSLATE_ERROR', ...err });
      return { success: false, ...err };
    }
    await notify({
      type: 'LC_IMAGE_TRANSLATE_RESULT',
      result: body,
      locked_features: guest ? [...GUEST_LOCKED_FEATURES] : [],
    });
    return { success: true };
  } catch {
    const err = { code: 'NETWORK_ERROR', message: 'Không thể kết nối tới máy chủ LinguaChat. Vui lòng thử lại.' };
    await notify({ type: 'LC_IMAGE_TRANSLATE_ERROR', ...err });
    return { success: false, ...err };
  }
}

/** Pages outside the chat apps have no content script: inject it on demand (activeTab + scripting). */
async function ensureImageContentScript(tabId, frameId) {
  try {
    const pong = await sendToTab(tabId, { type: 'LC_IMAGE_PING' }, frameId);
    if (pong?.ok) return;
  } catch {}
  const target = { tabId, frameIds: [typeof frameId === 'number' ? frameId : 0] };
  await chrome.scripting.insertCSS({ target, files: ['style.css'] }).catch(() => undefined);
  await chrome.scripting.executeScript({ target, files: ['image-translate.js'] });
}

async function handleImageMenuClick(info, tab) {
  if (info?.menuItemId !== IMAGE_MENU_ID || !tab?.id) return undefined;
  try {
    await ensureImageContentScript(tab.id, info.frameId);
  } catch {
    // chrome://, Web Store… không chèn được script: vẫn thử, lỗi hiển thị sẽ bị bỏ qua
  }
  return translateImageFromPage({
    srcUrl: info.srcUrl,
    tabId: tab.id,
    frameId: info.frameId,
    pageUrl: info.pageUrl || tab.url,
    windowId: tab.windowId,
  });
}

if (typeof chrome !== 'undefined') {
  chrome.runtime?.onInstalled?.addListener?.(() => registerImageContextMenu());
  chrome.contextMenus?.onClicked?.addListener?.((info, tab) => handleImageMenuClick(info, tab).catch(() => undefined));
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    handleMessage(request)
      .then((res) => {
        try {
          sendResponse(res);
        } catch {}
      })
      .catch((err) => {
        try {
          sendResponse({ success: false, error: err?.message || String(err) });
        } catch {}
      });
    return true;
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_SESSION,
    DEFAULT_PREFS,
    handleMessage,
    translateFreeChain,
    downgradeToGuest,
    normalizeBackendError,
    handleWritingAssistMessage,
    IMAGE_MENU_ID,
    acquireImage,
    translateImageFromPage,
    getOrCreateInstallId,
    registerImageContextMenu,
    normalizeImageError,
    imagePlatformFromUrl,
    handleImageMenuClick,
  };
}
