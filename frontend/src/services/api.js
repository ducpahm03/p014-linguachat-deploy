import { io } from 'socket.io-client';
import { ACCOUNTS, GIF_MOCK } from '../data/mockData';

/* =========== CONFIG =========== */
export const CONFIG = {
  // Khi backend chạy, chuyển thành false (hoặc đặt VITE_USE_MOCK="true" trong .env nếu muốn chạy mock)
  USE_MOCK: import.meta.env.VITE_USE_MOCK === 'true' ? true : false,
  API_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1',
  WS_URL: import.meta.env.VITE_WS_URL || 'http://localhost:3000',
  GOOGLE_CLIENT_ID: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
  FEATURES: { recap: true },
};

/* =========== Helpers =========== */
const mock = (fn, ms = 800) =>
  new Promise((ok, no) =>
    setTimeout(() => {
      try {
        ok(fn());
      } catch (e) {
        no(e);
      }
    }, ms),
  );

const http = async (path, method = 'GET', body) => {
  const token = localStorage.getItem('lc_token') || '';
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const res = await fetch(CONFIG.API_URL + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    const err = new Error(errorData.message || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = errorData.code || null;
    throw err;
  }
  return res.json();
};

/* =========== Ảnh trong chat (007-image-translation, US1) =========== */
const authHeader = () => {
  const token = localStorage.getItem('lc_token') || '';
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Lỗi giữ status, code và retry_after_seconds (429) để UI hiển thị đúng thông báo.
const toApiError = async (res) => {
  const body = await res.json().catch(() => ({}));
  const err = new Error(body.message || `HTTP ${res.status}`);
  err.status = res.status;
  err.code = body.code || null;
  const header = res.headers?.get?.('Retry-After');
  const retry = body.retry_after_seconds ?? (header != null ? Number(header) : null);
  err.retry_after_seconds = Number.isFinite(retry) ? retry : null;
  return err;
};

// POST /conversations/:id/images (multipart) — contracts/image-translation-api.md §1
export const sendImageMessage = async (conversationId, blob, { caption, width, height, clientTempId, replyToId, filename } = {}) => {
  const form = new FormData();
  const ext = (blob.type || 'image/jpeg').split('/')[1] || 'jpg';
  form.append('image', blob, filename || `image.${ext}`);
  if (caption && caption.trim()) form.append('caption', caption.trim());
  if (width) form.append('width', String(width));
  if (height) form.append('height', String(height));
  if (clientTempId) form.append('client_temp_id', clientTempId);
  if (replyToId) form.append('reply_to_id', replyToId);
  const res = await fetch(`${CONFIG.API_URL}/conversations/${conversationId}/images`, {
    method: 'POST',
    headers: authHeader(),
    body: form,
  });
  if (!res.ok) throw await toApiError(res);
  return res.json();
};

// GET /messages/:id/image cần JWT → tải bằng fetch rồi hiển thị qua blob: URL (cache theo message).
const imageUrlCache = new Map();

export const fetchMessageImage = (messageId) => {
  if (!imageUrlCache.has(messageId)) {
    const pending = (async () => {
      const res = await fetch(`${CONFIG.API_URL}/messages/${messageId}/image`, { headers: authHeader() });
      if (!res.ok) throw await toApiError(res);
      return URL.createObjectURL(await res.blob());
    })();
    pending.catch(() => imageUrlCache.delete(messageId));
    imageUrlCache.set(messageId, pending);
  }
  return imageUrlCache.get(messageId);
};

// Giải phóng blob: URL khi rời phòng (hoặc toàn bộ khi gọi không tham số).
export const clearImageCache = (messageIds) => {
  const ids = messageIds ? [...messageIds] : [...imageUrlCache.keys()];
  for (const id of ids) {
    const pending = imageUrlCache.get(id);
    if (!pending) continue;
    imageUrlCache.delete(id);
    pending.then((url) => URL.revokeObjectURL(url)).catch(() => {});
  }
};

// POST /messages/:id/translate-image — §3; bỏ target_lang để dùng preferred_lang.
export const translateImage = async (messageId, targetLang) => {
  const res = await fetch(`${CONFIG.API_URL}/messages/${messageId}/translate-image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(targetLang ? { target_lang: String(targetLang).toLowerCase() } : {}),
  });
  if (!res.ok) throw await toApiError(res);
  return res.json();
};

/* =========== API Services Khớp Chuẩn Backend NestJS =========== */
export const api = {
  // POST /auth/login
  login: async (email, password) => {
    if (CONFIG.USE_MOCK) {
      return mock(() => {
        const a = ACCOUNTS.find(x => x.email === email && x.password === password);
        if (!a) throw new Error('401');
        return { token: 'mock-token', user: { name: a.name, email: a.email, role: a.role } };
      }, 600);
    }
    const data = await http('/auth/login', 'POST', { email, password });
    return {
      token: data.access_token,
      user: {
        id: data.user.id,
        name: data.user.display_name || data.user.email,
        email: data.user.email,
        role: (data.user.role || 'USER').toLowerCase(),
        lang: (data.user.preferred_lang || 'vi').toUpperCase(),
        display_mode: data.user.display_mode,
      },
    };
  },

  // POST /auth/google
  googleLogin: async (idToken) => {
    if (CONFIG.USE_MOCK) {
      return mock(
        () => ({
          token: 'mock-google-token',
          user: {
            id: 'u-google-mock',
            name: 'Google Demo User',
            email: 'demo.google@gmail.com',
            role: 'user',
            lang: 'VI',
            display_mode: 'BOTH',
            needs_onboarding: true,
          },
          isNewUser: true,
          needsOnboarding: true,
        }),
        400,
      );
    }
    const data = await http('/auth/google', 'POST', { id_token: idToken });
    return {
      token: data.access_token,
      isNewUser: Boolean(data.is_new_user),
      needsOnboarding: Boolean(data.needs_onboarding),
      user: {
        id: data.user.id,
        name: data.user.display_name || data.user.email,
        email: data.user.email,
        role: (data.user.role || 'USER').toLowerCase(),
        lang: (data.user.preferred_lang || 'vi').toUpperCase(),
        display_mode: data.user.display_mode,
        needs_onboarding: Boolean(data.needs_onboarding),
      },
    };
  },

  // POST /auth/register
  register: async ({ email, password, display_name, preferred_lang = 'vi' }) => {
    if (CONFIG.USE_MOCK) {
      return mock(() => ({
        token: 'mock-token',
        user: { id: 'u-new', name: display_name, email, role: 'user', lang: preferred_lang.toUpperCase() },
      }), 600);
    }
    const data = await http('/auth/register', 'POST', {
      email,
      password,
      display_name,
      preferred_lang: preferred_lang.toLowerCase(),
    });
    return {
      token: data.access_token,
      user: {
        id: data.user.id,
        name: data.user.display_name || data.user.email,
        email: data.user.email,
        role: (data.user.role || 'USER').toLowerCase(),
        lang: (data.user.preferred_lang || 'vi').toUpperCase(),
        display_mode: data.user.display_mode,
      },
    };
  },

  // POST /auth/logout
  logout: async () => {
    if (CONFIG.USE_MOCK) return mock(() => ({ message: 'ok' }), 200);
    return http('/auth/logout', 'POST');
  },

  // POST /auth/forgot-password
  forgotPassword: async (email) => {
    if (CONFIG.USE_MOCK) return mock(() => ({ message: 'Đã gửi OTP (mock).' }), 400);
    return http('/auth/forgot-password', 'POST', { email });
  },

  // POST /auth/reset-password
  resetPassword: async ({ email, otp, new_password }) => {
    if (CONFIG.USE_MOCK) return mock(() => ({ message: 'Đặt lại mật khẩu thành công (mock).' }), 400);
    return http('/auth/reset-password', 'POST', { email, otp, new_password });
  },

  // POST /ai/writing-assist (AI Writing Copilot — 005-writing-copilot)
  writingAssist: async ({
    text,
    target_lang,
    tone = 'fix_only',
    conversation_id,
    recent_messages,
    native_lang = 'vi',
  }) => {
    if (CONFIG.USE_MOCK) {
      return mock(
        () => ({
          original_text: text,
          corrected_text: text.trim().endsWith('.') ? text.trim() : `${text.trim()}.`,
          source: 'llm',
          back_translation: target_lang === native_lang ? null : `[Dịch ngược] ${text.trim()}`,
          variants: {
            variant_1: `${text.trim()} (Phương án 1)`,
            variant_2: `${text.trim()} (Phương án 2)`,
          },
          edits: [],
          is_already_natural: true,
          glossary_applied: [],
          repaired: false,
          latency_ms: 250,
        }),
        400,
      );
    }
    const payload = {
      text,
      target_lang,
      tone,
      native_lang,
    };
    if (conversation_id) payload.conversation_id = conversation_id;
    if (Array.isArray(recent_messages) && recent_messages.length > 0) {
      payload.recent_messages = recent_messages;
    }
    return http('/ai/writing-assist', 'POST', payload);
  },

  // Dịch tin nhắn (Mock fallback khi gửi tin)
  translate: async (m, targetLang, o = {}) => {
    if (CONFIG.USE_MOCK) {
      return mock(() => {
        if (o.forceFail) throw new Error('timeout');
        return { latency: '345ms', translations: { [targetLang]: '[Translated] ' + m.originalText } };
      }, 1000);
    }
    // Khi chạy với backend thật, backend tự động điều phối qua WebSocket / internal AI
    return mock(() => ({
      latency: '280ms',
      translations: { [targetLang]: '[Đã dịch] ' + m.originalText }
    }), 500);
  },

  // GET /users (Danh bạ thành viên ACTIVE)
  getUsers: async () => {
    if (CONFIG.USE_MOCK) return [];
    return http('/users', 'GET');
  },

  // GET /conversations
  getConversations: async () => {
    if (CONFIG.USE_MOCK) return [];
    return http('/conversations', 'GET');
  },

  // POST /conversations
  createConversation: async ({ type = 'GROUP', title, member_ids = [] }) => {
    if (CONFIG.USE_MOCK) {
      return mock(() => ({
        id: 'conv-' + Date.now(),
        type,
        title: title || 'Nhóm mới',
        created_at: new Date().toISOString(),
      }), 300);
    }
    return http('/conversations', 'POST', { type, title, member_ids });
  },

  // POST /conversations/:id/members
  addConversationMember: async (conversationId, userId) => {
    if (CONFIG.USE_MOCK) return mock(() => ({}), 200);
    return http(`/conversations/${conversationId}/members`, 'POST', { user_id: userId });
  },

  // DELETE /conversations/:id/members/:user_id
  removeConversationMember: async (conversationId, userId) => {
    if (CONFIG.USE_MOCK) return mock(() => ({}), 200);
    return http(`/conversations/${conversationId}/members/${userId}`, 'DELETE');
  },

  // GET /conversations/:id/messages
  getMessages: async (conversationId, after) => {
    if (CONFIG.USE_MOCK) return [];
    const qs = after ? `?after=${encodeURIComponent(after)}` : '';
    return http(`/conversations/${conversationId}/messages${qs}`, 'GET');
  },

  // PUT /api/v1/translations/:id/edit (HITL Human-in-the-loop)
  saveEdit: async (translationId, lang, editedText) => {
    // Nếu là ID tin nhắn tạm/mock hoặc đang ở mock mode
    if (CONFIG.USE_MOCK || String(translationId).startsWith('m')) {
      return mock(() => ({}), 200);
    }
    return http(`/translations/${translationId}/edit`, 'PUT', {
      new_text: editedText,
    });
  },

  // POST /translations/:id/retry (Thử dịch lại khi FAILED)
  retryTranslation: async (translationId) => {
    if (CONFIG.USE_MOCK) return mock(() => ({ translated_text: '[Retried]', status: 'OK' }), 500);
    return http(`/translations/${translationId}/retry`, 'POST');
  },

  // POST /clarifications/:id/resolve
  clarify: async (clarificationId, resolvedText) => {
    if (CONFIG.USE_MOCK) return mock(() => ({}), 200);
    return http(`/clarifications/${clarificationId}/resolve`, 'POST', {
      resolved_text: resolvedText,
    });
  },

  // POST /translations/:id/rate (Đánh giá chất lượng 1-5 sao)
  rateTranslation: async (translationId, score) => {
    if (CONFIG.USE_MOCK) return mock(() => ({ score }), 200);
    return http(`/translations/${translationId}/rate`, 'POST', { score: Number(score) });
  },

  // POST /feedbacks (Tạo phản hồi lỗi thuật ngữ chờ Admin duyệt PENDING)
  createFeedback: async ({ translation_id, feedback_type = 'TERM_ERROR', comment, suggested_text }) => {
    if (CONFIG.USE_MOCK) return mock(() => ({ id: 'fb-' + Date.now(), status: 'PENDING' }), 200);
    return http('/feedbacks', 'POST', {
      translation_id,
      feedback_type,
      comment,
      ...(suggested_text ? { suggested_text } : {}),
    });
  },

  // Glossary: GET /glossary (read-only for all members), POST/PATCH/DELETE /admin/glossary (Admin)
  glossary: {
    list: async () => {
      if (CONFIG.USE_MOCK) return [];
      return http('/glossary', 'GET');
    },
    add: async (term) => {
      if (CONFIG.USE_MOCK) return mock(() => ({ id: 'gloss-' + Date.now() }), 200);
      return http('/admin/glossary', 'POST', {
        domain: term.domain || 'AUTOMOTIVE',
        definition: term.definition || `${term.en} - ${term.vi}`,
        terms: [
          { lang: 'en', term: term.en, is_preferred: true },
          { lang: 'vi', term: term.vi, is_preferred: true },
        ],
      });
    },
    update: async (id, payload) => {
      if (CONFIG.USE_MOCK) return mock(() => ({ id, ...payload }), 200);
      return http(`/admin/glossary/${id}`, 'PATCH', payload);
    },
    remove: async (termOrId) => {
      if (CONFIG.USE_MOCK) return mock(() => ({}), 200);
      const id = typeof termOrId === 'object' ? termOrId?.id : termOrId;
      if (!id) throw new Error('Thiếu ID thuật ngữ.');
      return http(`/admin/glossary/${id}`, 'DELETE');
    },
  },

  // GIF search & send
  searchGifs: q =>
    CONFIG.USE_MOCK
      ? mock(() => GIF_MOCK.filter(g => !q.trim() || g.title.toLowerCase().includes(q.trim().toLowerCase())), 200)
      : http('/gifs?q=' + encodeURIComponent(q)),

  sendGif: m =>
    CONFIG.USE_MOCK ? mock(() => ({}), 200) : http('/messages', 'POST', m),

  // Profile & Settings (MVP backend persists preferred_lang & display_mode via PATCH /users/me/preferences)
  saveProfile: async (d) => {
    if (CONFIG.USE_MOCK) return mock(() => ({}), 200);
    const payload = {};
    if (d.lang) payload.preferred_lang = String(d.lang).toLowerCase();
    if (d.display_mode) payload.display_mode = d.display_mode;
    if (Object.keys(payload).length > 0) {
      return http('/users/me/preferences', 'PATCH', payload);
    }
    return { ok: true, localOnly: true };
  },

  saveSettings: d => {
    if (CONFIG.USE_MOCK) return mock(() => ({}), 200);
    const payload = {};
    if (d.lang) payload.preferred_lang = String(d.lang).toLowerCase();
    if (d.display_mode) payload.display_mode = d.display_mode;
    return http('/users/me/preferences', 'PATCH', payload);
  },

  // Admin Portal APIs (Phase 6 & Phase 7)
  admin: {
    listFeedbacks: async () => (CONFIG.USE_MOCK ? [] : http('/admin/feedbacks', 'GET')),
    reviewFeedback: async (id, { status, domain }) =>
      CONFIG.USE_MOCK
        ? mock(() => ({ id, status }), 200)
        : http(`/admin/feedbacks/${id}/review`, 'PATCH', {
            status,
            ...(domain ? { domain } : {}),
          }),
    listUsers: async () => (CONFIG.USE_MOCK ? [] : http('/admin/users', 'GET')),
    updateUser: async (id, payload) =>
      CONFIG.USE_MOCK ? mock(() => ({ id, ...payload }), 200) : http(`/admin/users/${id}`, 'PATCH', payload),
    getMetrics: async (range = '7d') =>
      CONFIG.USE_MOCK
        ? mock(
            () => ({
              total_messages: 0,
              cache_hit_rate: 0,
              latency_p95_ms: 0,
              avg_rating: null,
              latest_bleu: null,
              total_cost_usd: 0,
            }),
            200,
          )
        : http(`/admin/metrics?range=${encodeURIComponent(range)}`, 'GET'),
    listLanguages: async () => (CONFIG.USE_MOCK ? [] : http('/admin/languages', 'GET')),
    upsertLanguage: async (payload) =>
      CONFIG.USE_MOCK ? mock(() => payload, 200) : http('/admin/languages', 'POST', payload),
    getAgentSettings: async () => (CONFIG.USE_MOCK ? {} : http('/admin/agent-settings', 'GET')),
    updateAgentSettings: async (payload) =>
      CONFIG.USE_MOCK ? mock(() => payload, 200) : http('/admin/agent-settings', 'PATCH', payload),
  },
};

/* =========== Socket.IO Client Khớp Chuẩn Backend WebSocket Gateway (/ws/chat) =========== */
let socketInstance = null;

export const getSocket = () => socketInstance;

export const connectSocket = (handlers = {}) => {
  if (CONFIG.USE_MOCK) return () => {};

  const token = localStorage.getItem('lc_token') || '';
  if (!token) return () => {};

  const socket = io(`${CONFIG.WS_URL}/ws/chat`, {
    auth: { token: `Bearer ${token}` },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  socketInstance = socket;

  socket.on('connect', () => {
    console.log('[WebSocket] Connected to /ws/chat');
    if (handlers.onConnect) handlers.onConnect();
  });

  socket.on('disconnect', (reason) => {
    console.warn('[WebSocket] Disconnected:', reason);
    if (handlers.onDisconnect) handlers.onDisconnect(reason);
  });

  socket.on('connect_error', (err) => {
    console.warn('[WebSocket] Connection error:', err.message);
    if (handlers.onError) handlers.onError(err);
  });

  // Lắng nghe tin nhắn mới (khớp ChatGateway: message_created)
  socket.on('message_created', (payload) => {
    if (handlers.onMessageCreated) handlers.onMessageCreated(payload);
  });

  // Lắng nghe bản dịch real-time từ backend (khớp ChatGateway: message_translated)
  socket.on('message_translated', (payload) => {
    if (handlers.onMessageTranslated) handlers.onMessageTranslated(payload);
  });

  // Lắng nghe cập nhật bản dịch khi có người sửa HITL / retry / clarify (translation_updated)
  socket.on('translation_updated', (payload) => {
    if (handlers.onTranslationUpdated) handlers.onTranslationUpdated(payload);
  });

  // Lắng nghe câu hỏi làm rõ từ AI (khớp ChatGateway: clarification_chip)
  socket.on('clarification_chip', (payload) => {
    if (handlers.onClarificationChip) handlers.onClarificationChip(payload);
  });

  // Lỗi từ gateway (LOCKED, UNAUTHORIZED, BUDGET_EXHAUSTED, VALIDATION_ERROR, FORBIDDEN)
  socket.on('error_event', (errPayload) => {
    console.warn('[WebSocket] Gateway error:', errPayload);
    if (handlers.onGatewayError) handlers.onGatewayError(errPayload);
  });

  return () => {
    socket.disconnect();
    socketInstance = null;
  };
};

// Gửi tin nhắn qua WebSocket: send_message
export const sendSocketMessage = ({ conversation_id, client_temp_id, content, reply_to_id = null }) => {
  if (!socketInstance || !socketInstance.connected) {
    console.warn('[WebSocket] Socket is not connected, cannot send message');
    return false;
  }
  socketInstance.emit('send_message', {
    conversation_id,
    client_temp_id,
    content,
    msg_type: 'TEXT',
    reply_to_id,
  });
  return true;
};

// Tham gia phòng: join_conversation
export const joinSocketConversation = (conversation_id, last_message_at) => {
  if (socketInstance && socketInstance.connected && conversation_id) {
    socketInstance.emit('join_conversation', { conversation_id, last_message_at });
  }
};
