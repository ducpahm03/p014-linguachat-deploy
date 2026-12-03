/* global chrome */
const DEFAULT_BACKEND_URL = 'http://localhost:3000';

export function normalizeBackendError(status, payload = {}) {
  const code = payload?.code;
  if (status === 401 || code === 'UNAUTHORIZED') {
    return {
      status: 401,
      code: 'UNAUTHORIZED',
      message: payload?.message || 'Phiên đăng nhập hết hạn. Vui lòng mở biểu tượng LinguaChat để đăng nhập lại.',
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
      message:
        payload?.message || 'Dịch vụ trợ lý soạn thảo AI tạm thời không khả dụng. Câu nháp của bạn vẫn được giữ nguyên.',
    };
  }
  return {
    status: status || 500,
    code: code || 'NETWORK_ERROR',
    message: payload?.message || 'Không thể kết nối tới máy chủ LinguaChat. Câu nháp của bạn vẫn được giữ nguyên.',
  };
}

function defaultGetStorage() {
  return new Promise((resolve) => {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.get(
        ['lc_token', 'lc_backend_url', 'lc_user', 'lc_target_lang', 'lc_default_tone', 'lc_read_context'],
        (items) => resolve(items || {}),
      );
    } else {
      resolve({});
    }
  });
}

export async function handleWritingAssistMessage(requestPayload, deps = {}) {
  const fetchFn = deps.fetchFn || globalThis.fetch;
  const getStorage = deps.getStorage || defaultGetStorage;

  const storage = await getStorage();
  const token = storage.lc_token;
  if (!token) {
    return {
      ok: false,
      error: normalizeBackendError(401, {
        code: 'UNAUTHORIZED',
        message: 'Bạn chưa đăng nhập LinguaChat trên Extension. Bấm biểu tượng LC trên thanh trình duyệt để đăng nhập.',
      }),
    };
  }

  const baseUrl = String(storage.lc_backend_url || DEFAULT_BACKEND_URL).replace(/\/+$/, '');
  const endpoint = `${baseUrl}/api/v1/ai/writing-assist`;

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
        tone: requestPayload.tone || 'fix_only',
        native_lang: requestPayload.native_lang || storage.lc_user?.preferred_lang || 'vi',
        recent_messages: Array.isArray(requestPayload.recent_messages) ? requestPayload.recent_messages : [],
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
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

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'LC_WRITING_ASSIST') {
      handleWritingAssistMessage(message.payload).then(sendResponse);
      return true; // keep async message channel open
    }
    return false;
  });
}
