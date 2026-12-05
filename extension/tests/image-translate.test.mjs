// T046 (+T060, T068) — 007-image-translation US2: right-click image translation in the extension.
// Run: cd frontend; npx vitest run --root .. --environment jsdom extension/tests
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const BG_PATH = require.resolve('../background.js');
const CS_PATH = require.resolve('../image-translate.js');

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const VIP_SESSION = {
  mode: 'vip',
  access_token: 'jwt-vip',
  api_base_url: 'http://localhost:3000/api/v1',
  web_app_url: 'http://localhost:5173',
  user: { id: 'u1', preferred_lang: 'vi' },
};
const GUEST_SESSION = { ...VIP_SESSION, mode: 'guest', access_token: null, user: null };

const block = (index, over = {}) => ({
  index,
  original_text: `orig ${index}`,
  source_lang: 'en',
  bbox: { x: 0.1, y: 0.25 * index, w: 0.5, h: 0.1 },
  confidence: 0.9,
  low_confidence: false,
  needs_translation: true,
  translated_text: `dịch ${index}`,
  source: 'llm',
  status: 'OK',
  pii_masked: false,
  safety_warning: null,
  ...over,
});

const result = (over = {}) => ({
  image_sha256: 'a'.repeat(64),
  target_lang: 'vi',
  tier: 'vip',
  status: 'OK',
  image_width: 1200,
  image_height: 1600,
  total_blocks: 2,
  translated_blocks: 2,
  truncated: false,
  ocr_engine: 'fixture',
  cached: false,
  latency_ms: 800,
  blocks: [block(0), block(1)],
  ...over,
});

function createChromeMock({ session = GUEST_SESSION, prefs = { target_lang: 'vi' }, store: extra = {}, tabReplies = {} } = {}) {
  const store = { session, prefs, ...extra };
  const toTab = [];
  globalThis.chrome = {
    storage: {
      local: {
        get: vi.fn(async (keys) => {
          const list = Array.isArray(keys) ? keys : keys ? [keys] : Object.keys(store);
          return Object.fromEntries(list.filter((k) => store[k] !== undefined).map((k) => [k, store[k]]));
        }),
        set: vi.fn(async (obj) => Object.assign(store, obj)),
      },
      onChanged: { addListener: vi.fn() },
    },
    runtime: {
      onMessage: { addListener: vi.fn() },
      onInstalled: { addListener: vi.fn() },
      sendMessage: vi.fn(),
    },
    contextMenus: { create: vi.fn(), onClicked: { addListener: vi.fn() } },
    scripting: { executeScript: vi.fn(async () => []), insertCSS: vi.fn(async () => undefined) },
    tabs: {
      query: vi.fn((_q, cb) => cb && cb([])),
      create: vi.fn(async () => ({})),
      captureVisibleTab: vi.fn(async () => `data:image/png;base64,${PNG_B64}`),
      sendMessage: vi.fn(async (tabId, msg) => {
        toTab.push(msg);
        const reply = tabReplies[msg.type];
        if (typeof reply === 'function') return reply(msg);
        if (reply instanceof Error) throw reply;
        return reply ?? { ok: true };
      }),
    },
  };
  return { store, toTab };
}

function loadBackground() {
  delete require.cache[BG_PATH];
  return require('../background.js');
}

function loadContentScript() {
  delete require.cache[CS_PATH];
  delete window.__lcImageTranslateLoaded;
  return require('../image-translate.js');
}

const okJson = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers(headers),
  json: async () => body,
});
const okBlob = (type = 'image/png') => ({
  ok: true,
  status: 200,
  headers: new Headers({ 'content-type': type }),
  blob: async () => new Blob([Uint8Array.from(atob(PNG_B64), (c) => c.charCodeAt(0))], { type }),
});

function apiCalls(fetchMock) {
  return fetchMock.mock.calls.filter(([url]) => String(url).includes('/extension/'));
}

const CLICK = { srcUrl: 'https://cdn.discordapp.com/attachments/1/2/menu.png', tabId: 7, frameId: 0, pageUrl: 'https://discord.com/channels/1', windowId: 3 };

describe('007 US2 — background: context menu, image acquisition, endpoints (T046)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    delete globalThis.chrome;
    delete globalThis.OffscreenCanvas;
    delete globalThis.createImageBitmap;
  });

  it('registers "Dịch ảnh với LinguaChat" for images on install', () => {
    createChromeMock();
    const bg = loadBackground();
    expect(chrome.runtime.onInstalled.addListener).toHaveBeenCalled();
    chrome.runtime.onInstalled.addListener.mock.calls[0][0]({ reason: 'install' });
    expect(chrome.contextMenus.create).toHaveBeenCalledWith(
      expect.objectContaining({ id: bg.IMAGE_MENU_ID, title: 'Dịch ảnh với LinguaChat', contexts: ['image'] }),
      expect.any(Function),
    );
    expect(chrome.contextMenus.onClicked.addListener).toHaveBeenCalled();
  });

  it('blob:/data: images are read by the content script (LC_IMAGE_READ_BLOB)', async () => {
    const { toTab } = createChromeMock({
      tabReplies: { LC_IMAGE_READ_BLOB: { ok: true, base64: PNG_B64, mime_type: 'image/png' } },
    });
    globalThis.fetch = vi.fn();
    const bg = loadBackground();
    const got = await bg.acquireImage('blob:https://web.telegram.org/abc', 7, { frameId: 0, windowId: 3 });
    expect(got.ok).toBe(true);
    expect(got.blob.type).toBe('image/png');
    expect(toTab.map((m) => m.type)).toEqual(['LC_IMAGE_READ_BLOB']);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(chrome.tabs.captureVisibleTab).not.toHaveBeenCalled();
  });

  it('http(s) images are fetched by the service worker', async () => {
    const { toTab } = createChromeMock();
    globalThis.fetch = vi.fn(async () => okBlob('image/jpeg'));
    const bg = loadBackground();
    const got = await bg.acquireImage(CLICK.srcUrl, 7, { frameId: 0, windowId: 3 });
    expect(got.ok).toBe(true);
    expect(got.blob.type).toBe('image/jpeg');
    expect(globalThis.fetch).toHaveBeenCalledWith(CLICK.srcUrl, expect.objectContaining({ credentials: 'omit' }));
    expect(toTab).toEqual([]);
  });

  it('falls back to captureVisibleTab and crops rect × devicePixelRatio', async () => {
    createChromeMock({
      tabReplies: { LC_IMAGE_ELEMENT_RECT: { ok: true, rect: { x: 10, y: 20, width: 300, height: 400 }, dpr: 2 } },
    });
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).startsWith('data:')) return okBlob('image/png');
      throw new TypeError('Failed to fetch (CORS)');
    });
    const drawImage = vi.fn();
    const canvases = [];
    globalThis.createImageBitmap = vi.fn(async () => ({ width: 2000, height: 1600 }));
    globalThis.OffscreenCanvas = class {
      constructor(w, h) {
        this.width = w;
        this.height = h;
        canvases.push(this);
      }
      getContext() {
        return { drawImage };
      }
      async convertToBlob(opts) {
        return new Blob(['png'], { type: opts?.type || 'image/png' });
      }
    };
    const bg = loadBackground();
    const got = await bg.acquireImage(CLICK.srcUrl, 7, { frameId: 0, windowId: 3 });
    expect(got.ok).toBe(true);
    expect(chrome.tabs.captureVisibleTab).toHaveBeenCalledWith(3, { format: 'png' });
    expect(canvases[0]).toMatchObject({ width: 600, height: 800 });
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 20, 40, 600, 800, 0, 0, 600, 800);
  });

  it('when all 3 steps fail: LC_IMAGE_TRANSLATE_ERROR and no API call', async () => {
    const { toTab } = createChromeMock({
      tabReplies: { LC_IMAGE_ELEMENT_RECT: { ok: false }, LC_IMAGE_READ_BLOB: { ok: false, error: 'revoked' } },
    });
    chrome.tabs.captureVisibleTab.mockRejectedValue(new Error('no activeTab'));
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const bg = loadBackground();
    await bg.translateImageFromPage({ ...CLICK, srcUrl: 'blob:https://chat.zalo.me/x' });
    const err = toTab.find((m) => m.type === 'LC_IMAGE_TRANSLATE_ERROR');
    expect(err).toMatchObject({ code: 'IMAGE_UNREADABLE', message: expect.stringContaining('Không thể đọc ảnh này') });
    expect(err.request_id).toBe(toTab.find((m) => m.type === 'LC_IMAGE_TRANSLATE_START').request_id);
    expect(apiCalls(globalThis.fetch)).toEqual([]);
  });

  it('VIP session → VIP endpoint with JWT, form fields, locked_features []', async () => {
    const { toTab } = createChromeMock({ session: VIP_SESSION, prefs: { target_lang: 'ja' } });
    globalThis.fetch = vi.fn(async (url) => (String(url).includes('/extension/') ? okJson(200, result({ tier: 'vip' })) : okBlob()));
    const bg = loadBackground();
    await bg.translateImageFromPage(CLICK);

    const [[url, init]] = apiCalls(globalThis.fetch);
    expect(url).toBe('http://localhost:3000/api/v1/extension/translate-image');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer jwt-vip');
    expect(init.headers['X-LC-Install-Id']).toBeUndefined();
    expect(init.body.get('target_lang')).toBe('ja');
    expect(init.body.get('platform')).toBe('discord');
    expect(init.body.get('image')).toBeInstanceOf(Blob);

    const done = toTab.find((m) => m.type === 'LC_IMAGE_TRANSLATE_RESULT');
    expect(done.locked_features).toEqual([]);
    expect(done.result.tier).toBe('vip');
  });

  it('Guest → guest endpoint with an install id generated once and persisted', async () => {
    const { store, toTab } = createChromeMock({ session: GUEST_SESSION });
    globalThis.fetch = vi.fn(async (url) =>
      String(url).includes('/extension/') ? okJson(200, result({ tier: 'guest' })) : okBlob(),
    );
    const bg = loadBackground();
    await bg.translateImageFromPage({ ...CLICK, pageUrl: 'https://www.messenger.com/t/1' });
    await bg.translateImageFromPage({ ...CLICK, pageUrl: 'https://example.com/post' });

    const calls = apiCalls(globalThis.fetch);
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toBe('http://localhost:3000/api/v1/extension/guest/translate-image');
    const id1 = calls[0][1].headers['X-LC-Install-Id'];
    expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(calls[1][1].headers['X-LC-Install-Id']).toBe(id1);
    expect(store.install_id).toBe(id1);
    expect(calls[0][1].headers.Authorization).toBeUndefined();
    expect(calls[0][1].body.get('platform')).toBe('messenger');
    expect(calls[1][1].body.get('platform')).toBe('web');
    expect(toTab.filter((m) => m.type === 'LC_IMAGE_TRANSLATE_RESULT')[0].locked_features).toEqual(['ai_context', 'glossary']);
  });

  it('unsupported preferred language falls back to a supported target', async () => {
    createChromeMock({ session: GUEST_SESSION, prefs: { target_lang: 'ko' } });
    globalThis.fetch = vi.fn(async (url) => (String(url).includes('/extension/') ? okJson(200, result()) : okBlob()));
    const bg = loadBackground();
    await bg.translateImageFromPage(CLICK);
    expect(['vi', 'en', 'ja']).toContain(apiCalls(globalThis.fetch)[0][1].body.get('target_lang'));
  });

  it('VIP 401 → downgradeToGuest, then retried once as Guest', async () => {
    const { store, toTab } = createChromeMock({ session: VIP_SESSION });
    let n = 0;
    globalThis.fetch = vi.fn(async (url) => {
      if (!String(url).includes('/extension/')) return okBlob();
      n += 1;
      return n === 1 ? okJson(401, { code: 'UNAUTHORIZED', message: 'expired' }) : okJson(200, result({ tier: 'guest' }));
    });
    const bg = loadBackground();
    await bg.translateImageFromPage(CLICK);
    expect(store.session).toMatchObject({ mode: 'guest', access_token: null, last_error: 'UNAUTHORIZED' });
    const calls = apiCalls(globalThis.fetch);
    expect(calls.map(([u]) => u)).toEqual([
      'http://localhost:3000/api/v1/extension/translate-image',
      'http://localhost:3000/api/v1/extension/guest/translate-image',
    ]);
    expect(toTab.find((m) => m.type === 'LC_IMAGE_TRANSLATE_RESULT').locked_features).toEqual(['ai_context', 'glossary']);
  });

  it('403 LOCKED also downgrades', async () => {
    const { store } = createChromeMock({ session: VIP_SESSION });
    globalThis.fetch = vi.fn(async (url) =>
      String(url).includes('/extension/translate-image') && !String(url).includes('guest')
        ? okJson(403, { code: 'LOCKED' })
        : String(url).includes('/extension/')
          ? okJson(200, result({ tier: 'guest' }))
          : okBlob(),
    );
    const bg = loadBackground();
    await bg.translateImageFromPage(CLICK);
    expect(store.session.last_error).toBe('LOCKED');
  });

  it('429 → error message with the number of seconds', async () => {
    const { toTab } = createChromeMock({ session: GUEST_SESSION });
    globalThis.fetch = vi.fn(async (url) =>
      String(url).includes('/extension/')
        ? okJson(429, { code: 'RATE_LIMITED', retry_after_seconds: 23 }, { 'Retry-After': '23' })
        : okBlob(),
    );
    const bg = loadBackground();
    await bg.translateImageFromPage(CLICK);
    const err = toTab.find((m) => m.type === 'LC_IMAGE_TRANSLATE_ERROR');
    expect(err).toMatchObject({ code: 'RATE_LIMITED', retry_after_seconds: 23 });
    expect(err.message).toContain('23 giây');
  });

  it('T068: 503 OCR_UNAVAILABLE → friendly "Dịch ảnh tạm thời không khả dụng"', async () => {
    const { toTab } = createChromeMock({ session: VIP_SESSION });
    globalThis.fetch = vi.fn(async (url) =>
      String(url).includes('/extension/') ? okJson(503, { code: 'OCR_UNAVAILABLE', message: 'x' }) : okBlob(),
    );
    const bg = loadBackground();
    await bg.translateImageFromPage(CLICK);
    const err = toTab.find((m) => m.type === 'LC_IMAGE_TRANSLATE_ERROR');
    expect(err.code).toBe('OCR_UNAVAILABLE');
    expect(err.message).toContain('Dịch ảnh tạm thời không khả dụng');
  });

  it('menu click injects the content script when the tab has none, then starts', async () => {
    const { toTab } = createChromeMock({
      session: GUEST_SESSION,
      tabReplies: { LC_IMAGE_PING: new Error('Could not establish connection') },
    });
    globalThis.fetch = vi.fn(async (url) => (String(url).includes('/extension/') ? okJson(200, result()) : okBlob()));
    const bg = loadBackground();
    const onClicked = chrome.contextMenus.onClicked.addListener.mock.calls[0][0];
    await onClicked(
      { menuItemId: bg.IMAGE_MENU_ID, srcUrl: CLICK.srcUrl, frameId: 0, pageUrl: 'https://example.com/' },
      { id: 7, windowId: 3 },
    );
    expect(chrome.scripting.executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 7, frameIds: [0] }, files: ['image-translate.js'] }),
    );
    expect(chrome.scripting.insertCSS).toHaveBeenCalledWith(expect.objectContaining({ files: ['style.css'] }));
    expect(toTab.some((m) => m.type === 'LC_IMAGE_TRANSLATE_START')).toBe(true);
  });
});

describe('007 US2 — content script: overlay, panel, guest banner (T046, T060)', () => {
  let cs;
  let img;

  beforeEach(() => {
    vi.restoreAllMocks();
    createChromeMock();
    document.body.innerHTML = '<p>chat</p><img id="pic" src="https://cdn.discordapp.com/x.png" alt="">';
    img = document.getElementById('pic');
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 1600, configurable: true });
    img.getBoundingClientRect = () => ({ left: 20, top: 30, x: 20, y: 30, width: 300, height: 400, right: 320, bottom: 430 });
    cs = loadContentScript();
    img.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
  });

  const send = (msg) => cs.handleImageMessage(msg);

  it('answers LC_IMAGE_ELEMENT_RECT for the right-clicked image', async () => {
    const res = await send({ type: 'LC_IMAGE_ELEMENT_RECT', src_url: img.src });
    expect(res).toMatchObject({ ok: true, rect: { x: 20, y: 30, width: 300, height: 400 } });
    expect(typeof res.dpr).toBe('number');
  });

  it('LC_IMAGE_READ_BLOB returns base64 + mime type', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob([Uint8Array.from(atob(PNG_B64), (c) => c.charCodeAt(0))], { type: 'image/png' }),
    }));
    const res = await send({ type: 'LC_IMAGE_READ_BLOB', src_url: 'blob:https://x/1' });
    expect(res).toMatchObject({ ok: true, mime_type: 'image/png', base64: PNG_B64 });
  });

  it('shows a pending badge, then an overlay sized like the displayed image (300×400 for 1200×1600)', async () => {
    await send({ type: 'LC_IMAGE_TRANSLATE_START', request_id: 'r1', src_url: img.src });
    expect(document.querySelector('.lc-img-badge').textContent).toContain('Đang dịch ảnh');

    await send({ type: 'LC_IMAGE_TRANSLATE_RESULT', request_id: 'r1', result: result(), locked_features: [] });
    expect(document.querySelector('.lc-img-badge')).toBeNull();
    const overlay = document.querySelector('.lc-img-overlay');
    expect(overlay.style.width).toBe('300px');
    expect(overlay.style.height).toBe('400px');
    expect(overlay.style.left).toBe(`${20 + window.scrollX}px`);
    const boxes = overlay.querySelectorAll('.lc-img-box');
    expect(boxes).toHaveLength(2);
    expect(boxes[1].style.left).toBe('10%');
    expect(boxes[1].style.top).toBe('25%');
    expect(boxes[1].style.width).toBe('50%');
    expect(boxes[1].textContent).toContain('dịch 1');
  });

  it('panel lists translations; toggle hides the overlay; copy writes all lines', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await send({ type: 'LC_IMAGE_TRANSLATE_RESULT', request_id: 'r1', result: result(), locked_features: [] });
    const items = document.querySelectorAll('.lc-img-item');
    expect([...items].map((i) => i.querySelector('.lc-img-trans').textContent)).toEqual(['dịch 0', 'dịch 1']);

    document.querySelector('.lc-img-toggle').click();
    expect(document.querySelector('.lc-img-overlay').hidden).toBe(true);
    document.querySelector('.lc-img-copy').click();
    expect(writeText).toHaveBeenCalledWith('dịch 0\ndịch 1');
    expect(document.querySelector('.lc-img-locked')).toBeNull();
  });

  it('Guest sees the VIP-locked banner and "Đăng nhập qua Web" sends OPEN_WEB_LOGIN', async () => {
    await send({
      type: 'LC_IMAGE_TRANSLATE_RESULT',
      request_id: 'r1',
      result: result({ tier: 'guest', blocks: [block(0, { source: 'free_mt' })] }),
      locked_features: ['ai_context', 'glossary'],
    });
    const banner = document.querySelector('.lc-img-locked');
    expect(banner.textContent).toContain('Dịch AI ngữ cảnh & Glossary — Cần đăng nhập tài khoản LinguaChat');
    const btn = [...banner.querySelectorAll('button')].find((b) => b.textContent === 'Đăng nhập qua Web');
    btn.click();
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'OPEN_WEB_LOGIN' });
  });

  it('T060: safety badge and failed-segment state in panel and overlay', async () => {
    await send({
      type: 'LC_IMAGE_TRANSLATE_RESULT',
      request_id: 'r1',
      result: result({
        status: 'PARTIAL',
        blocks: [
          block(0, { safety_warning: 'PhishTank Guard: phishing link' }),
          block(1, { status: 'FAILED', translated_text: null, source: 'fallback' }),
        ],
      }),
      locked_features: [],
    });
    const items = document.querySelectorAll('.lc-img-item');
    const badge = items[0].querySelector('.lc-img-safety');
    expect(badge.textContent).toContain('Cảnh báo an toàn');
    expect(badge.title).toBe('PhishTank Guard: phishing link');
    expect(items[1].textContent).toContain('Không dịch được đoạn này');

    const boxes = document.querySelectorAll('.lc-img-box');
    expect(boxes[0].classList.contains('lc-img-box--warn')).toBe(true);
    expect(boxes[0].querySelector('.lc-img-safety')).not.toBeNull();
    expect(boxes[1].classList.contains('lc-img-box--failed')).toBe(true);
    expect(boxes[1].textContent).toContain('Không dịch được đoạn này');
  });

  it('low-confidence blocks are labelled; untrusted text is rendered as text, never HTML', async () => {
    await send({
      type: 'LC_IMAGE_TRANSLATE_RESULT',
      request_id: 'r1',
      result: result({ blocks: [block(0, { low_confidence: true, translated_text: '<img src=x onerror=alert(1)>' })] }),
      locked_features: [],
    });
    expect(document.querySelector('.lc-img-item').textContent).toContain('Độ tin cậy thấp');
    expect(document.querySelector('.lc-img-box').classList.contains('lc-img-box--low')).toBe(true);
    expect(document.querySelectorAll('.lc-img-root img')).toHaveLength(0);
  });

  it('NO_TEXT and errors show a friendly message instead of a list', async () => {
    await send({ type: 'LC_IMAGE_TRANSLATE_RESULT', request_id: 'r1', result: result({ status: 'NO_TEXT', blocks: [], total_blocks: 0 }), locked_features: [] });
    expect(document.querySelector('.lc-img-panel').textContent).toContain('Không tìm thấy chữ');

    await send({ type: 'LC_IMAGE_TRANSLATE_ERROR', request_id: 'r2', code: 'RATE_LIMITED', message: 'Thử lại sau 23 giây.' });
    expect(document.querySelector('.lc-img-error').textContent).toContain('23 giây');
    expect(document.querySelectorAll('.lc-img-root')).toHaveLength(1); // one result per image
  });
});
