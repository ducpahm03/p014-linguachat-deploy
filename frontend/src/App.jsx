import { useState, useEffect, useCallback, useRef } from 'react';
import { AppCtx } from './contexts/AppContext';
import { GLOSSARY0 } from './data/mockData';
import { api, connectSocket, joinSocketConversation, sendSocketMessage, sendImageMessage, clearImageCache, CONFIG } from './services/api';
import { resizeForUpload } from './lib/imageResize';
import { getUiStrings } from './lib/i18n';
import { Toast } from './components/ui/Common';
import LoginScreen from './components/auth/LoginScreen';
import LandingPage from './components/auth/LandingPage';
import LeftSidebar from './components/layout/LeftSidebar';
import RightSidebar from './components/layout/RightSidebar';
import ChatArea from './components/chat/ChatArea';
import RecapView from './components/chat/RecapView';
import SettingsModal from './components/modals/SettingsModal';
import ProfileModal from './components/modals/ProfileModal';
import { CreateRoomModal, ManageMembersModal } from './components/modals/CreateRoomModal';
import OnboardingLanguageModal from './components/modals/OnboardingLanguageModal';
import AdminPortal from './components/admin/AdminPortal';
import ExtensionConnectBanner from './components/auth/ExtensionConnectBanner';

function formatTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function displayModeToUi(dm) {
  const upper = String(dm || '').toUpperCase();
  if (upper === 'ORIGINAL') return 'orig';
  if (upper === 'TRANSLATED') return 'trans';
  return 'both';
}

function uiModeToDisplayMode(m) {
  if (m === 'orig') return 'ORIGINAL';
  if (m === 'trans') return 'TRANSLATED';
  return 'BOTH';
}

function engineToSource(engine) {
  const e = String(engine || '').toUpperCase();
  if (e === 'MT_FALLBACK') return 'fallback';
  if (e === 'CACHE') return 'cache';
  if (e === 'USER_EDIT') return 'user_edit';
  return 'llm';
}

function mapConversationToRoom(conv, currentUser) {
  const isGroup = (conv.type || 'GROUP').toUpperCase() === 'GROUP';
  const memberList = Array.isArray(conv.members)
    ? conv.members.map((m) => ({
        id: m.user?.id || m.user_id,
        name: m.user?.display_name || 'Thành viên',
        lang: (m.user?.preferred_lang || 'vi').toUpperCase(),
        role: m.member_role || 'MEMBER',
      }))
    : [];
  let title = conv.title;
  if (!title && !isGroup && Array.isArray(conv.members)) {
    const partner = conv.members.find((m) => m.user_id !== currentUser?.id)?.user;
    if (partner?.display_name) title = partner.display_name;
  }
  return {
    id: conv.id,
    type: isGroup ? 'group' : 'direct',
    name: title || (isGroup ? 'Nhóm chat' : 'Trò chuyện 1-1'),
    flags: '🇻🇳🌐',
    lang: (currentUser?.lang || 'EN').toUpperCase(),
    domain: 'GENERAL',
    members: memberList.length,
    memberList,
    unread: 0,
    created_by: conv.created_by,
  };
}

// 007-image-translation: URL ảnh luôn theo contract §2 (tải bằng fetch có JWT, không gắn thẳng vào <img>).
function mapImageFields(msgType, id, image) {
  if (msgType !== 'IMAGE') return { msgType: msgType || 'TEXT', image: null };
  return {
    msgType: 'IMAGE',
    image: {
      url: image?.url || `/api/v1/messages/${id}/image`,
      mime_type: image?.mime_type || null,
      width: image?.width ?? null,
      height: image?.height ?? null,
    },
  };
}

function mapMessageFromApi(msg, currentUser) {
  const isMe = msg.sender_id === currentUser?.id;
  const translationsMap = {};
  const firstTrans = Array.isArray(msg.translations) ? msg.translations[0] : null;
  if (Array.isArray(msg.translations)) {
    for (const t of msg.translations) {
      if (t.translated_text) {
        translationsMap[(t.target_lang || 'EN').toUpperCase()] = t.translated_text;
      }
    }
  }

  return {
    id: msg.id,
    roomId: msg.conversation_id,
    sender: isMe
      ? { id: 'me', name: currentUser?.name || msg.sender?.display_name || 'Tôi' }
      : { id: msg.sender_id, name: msg.sender?.display_name || 'Thành viên' },
    originalText: msg.content || '',
    originalLang: (msg.source_lang || 'und').toUpperCase(),
    ...mapImageFields(msg.msg_type, msg.id, msg.image || msg.attachment),
    translations: Object.keys(translationsMap).length > 0 ? translationsMap : null,
    translationId: firstTrans?.id || null,
    engine: firstTrans?.engine || null,
    source: firstTrans ? engineToSource(firstTrans.engine) : null,
    cacheHit: Boolean(firstTrans?.from_cache || firstTrans?.engine === 'CACHE'),
    latency: firstTrans?.latency_ms ? `${firstTrans.latency_ms}ms` : null,
    edited: Boolean(firstTrans?.is_edited),
    failed: firstTrans?.status === 'FAILED',
    aiOff: false,
    lang: (firstTrans?.target_lang || currentUser?.lang || 'EN').toUpperCase(),
    thread: msg.thread_id || null,
    time: formatTime(msg.created_at),
    createdAt: msg.created_at,
    clarify: null,
  };
}

export default function App() {
  const [rooms, setRooms] = useState([]);
  const [roomId, setRoomId] = useState(null);
  const [view, setView] = useState('chat');
  const [authView, setAuthView] = useState('landing'); // 'landing' | 'login' | 'register'
  const [messages, setMessages] = useState([]);
  const [glossary, setGlossary] = useState(GLOSSARY0);
  const [user, setUser] = useState(() => {
    try {
      const token = localStorage.getItem('lc_token');
      if (!token && !CONFIG.USE_MOCK) return null;
      return JSON.parse(localStorage.getItem('lc_user'));
    } catch {
      return null;
    }
  });
  const role = user?.role;
  const userId = user?.id || null;
  const userRef = useRef(user);
  userRef.current = user;

  const [mode, setMode] = useState(() => displayModeToUi(user?.display_mode));
  const [aiOn, setAiOn] = useState(true);
  const [modal, setModal] = useState(null);
  const [extConnectOpen, setExtConnectOpen] = useState(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('connect_extension') === '1',
  );
  const [settings, setSettings] = useState(() => {
    const d = { lang: user?.lang || 'VI', notify: true, sound: true, privacy: true };
    try {
      const saved = JSON.parse(localStorage.getItem('lc_settings')) || {};
      return { ...d, ...saved, ...(user?.lang ? { lang: user.lang } : {}) };
    } catch {
      return d;
    }
  });
  const [toastText, setToastText] = useState('');
  const toast = useCallback((t) => {
    setToastText(t);
    setTimeout(() => setToastText(''), 2500);
  }, []);

  const login = (u, remember, token) => {
    try {
      localStorage.setItem('lc_token', token || '');
      remember ? localStorage.setItem('lc_user', JSON.stringify(u)) : localStorage.removeItem('lc_user');
    } catch {}
    setUser(u);
    if (u?.display_mode) {
      setMode(displayModeToUi(u.display_mode));
    }
    if (u?.lang) {
      setSettings((s) => ({ ...s, lang: u.lang.toUpperCase() }));
    }
  };

  const logout = useCallback(() => {
    api.logout().catch(() => {});
    setUser(null);
    setRooms([]);
    setMessages([]);
    setRoomId(null);
    setView('chat');
    setAuthView('landing');
    try {
      localStorage.removeItem('lc_user');
      localStorage.removeItem('lc_token');
    } catch {}
  }, []);

  const patch = (id, fn) =>
    setMessages((p) => p.map((m) => (m.id === id ? { ...m, ...(typeof fn === 'function' ? fn(m) : fn) } : m)));
  const now = () => formatTime();

  // Load real conversations from GET /conversations
  const loadConversations = useCallback(async () => {
    const currentUser = userRef.current;
    if (!userId || !currentUser) return;
    try {
      const list = await api.getConversations();
      const mapped = Array.isArray(list) ? list.map((c) => mapConversationToRoom(c, currentUser)) : [];
      setRooms(mapped);
      setRoomId((prev) => (prev && mapped.some((r) => r.id === prev) ? prev : mapped[0]?.id || null));
    } catch (err) {
      if (err?.status === 401) {
        logout();
        return;
      }
      toast(err?.message || 'Không tải được danh sách phòng chat.');
    }
  }, [userId, toast, logout]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Load real glossary entries from GET /glossary for all authenticated members
  const loadGlossary = useCallback(async () => {
    if (!userId) return;
    try {
      const list = await api.glossary.list();
      const mapped = (Array.isArray(list) ? list : []).map((entry) => {
        const enTerm = entry.terms?.find((t) => t.lang === 'en')?.term || '';
        const viTerm = entry.terms?.find((t) => t.lang === 'vi')?.term || '';
        return {
          id: entry.id,
          domain: entry.domain || 'GENERAL',
          definition: entry.definition || '',
          en: enTerm || entry.terms?.[0]?.term || '(chưa có EN)',
          vi: viTerm || entry.terms?.[1]?.term || entry.definition || '(chưa có VI)',
        };
      });
      setGlossary(mapped);
    } catch (err) {
      toast(err?.message || 'Không tải được danh sách từ điển.');
    }
  }, [userId, toast]);

  useEffect(() => {
    loadGlossary();
  }, [loadGlossary]);

  // Load real message history from GET /conversations/:id/messages whenever roomId changes
  useEffect(() => {
    const currentUser = userRef.current;
    if (!userId || !currentUser || !roomId) return;
    let cancelled = false;
    api
      .getMessages(roomId)
      .then((list) => {
        if (cancelled) return;
        const mapped = Array.isArray(list) ? list.map((m) => mapMessageFromApi(m, currentUser)) : [];
        setMessages((prev) => {
          const others = prev.filter((m) => m.roomId !== roomId);
          return [...others, ...mapped];
        });
      })
      .catch((err) => {
        if (!cancelled) toast(err?.message || 'Không tải được lịch sử tin nhắn.');
      });
    return () => {
      cancelled = true;
      clearImageCache();
    };
  }, [userId, roomId, toast]);

  const handleCreateRoom = async (payload) => {
    const created = await api.createConversation(payload);
    const mapped = mapConversationToRoom(created, user);
    setRooms((prev) => [mapped, ...prev]);
    setRoomId(mapped.id);
    setView('chat');
    toast(`Đã tạo phòng "${mapped.name}"`);
  };

  const activeRoomRef = useRef(roomId);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    activeRoomRef.current = roomId;
    if (userId && roomId) {
      joinSocketConversation(roomId);
    }
  }, [userId, roomId]);

  // WebSocket realtime (/ws/chat)
  useEffect(() => {
    if (!userId) return;
    let hasConnectedOnce = false;
    return connectSocket({
      onConnect: () => {
        const currentUser = userRef.current;
        const activeId = activeRoomRef.current;
        if (activeId) {
          const roomMsgs = messagesRef.current.filter((m) => m.roomId === activeId && m.createdAt);
          const lastCreatedAt = roomMsgs.length > 0 ? roomMsgs[roomMsgs.length - 1].createdAt : undefined;
          joinSocketConversation(activeId, lastCreatedAt);
          if (hasConnectedOnce && lastCreatedAt && currentUser) {
            api
              .getMessages(activeId, lastCreatedAt)
              .then((missed) => {
                if (!Array.isArray(missed) || missed.length === 0) return;
                const mapped = missed.map((m) => mapMessageFromApi(m, currentUser));
                setMessages((prev) => {
                  const existingIds = new Set(prev.map((x) => x.id));
                  const fresh = mapped.filter((x) => !existingIds.has(x.id));
                  return fresh.length > 0 ? [...prev, ...fresh] : prev;
                });
              })
              .catch(() => {});
          }
        }
        hasConnectedOnce = true;
      },
      onDisconnect: (reason) => {
        if (reason !== 'io client disconnect') {
          toast('Mất kết nối máy chủ, đang tự động kết nối lại...');
        }
      },
      onMessageCreated: (payload) => {
        const currentUser = userRef.current;
        const isMe = payload.sender?.id === currentUser?.id;
        const incoming = {
          id: payload.message_id,
          roomId: payload.conversation_id,
          sender: isMe
            ? { id: 'me', name: currentUser?.name || 'Tôi' }
            : { id: payload.sender?.id || 'other', name: payload.sender?.display_name || 'Thành viên' },
          originalText: payload.content || '',
          originalLang: (payload.source_lang || 'und').toUpperCase(),
          ...mapImageFields(payload.msg_type, payload.message_id, payload.image),
          pending: false,
          translations: null,
          translationId: null,
          failed: false,
          aiOff: false,
          lang: (currentUser?.lang || 'VI').toUpperCase(),
          thread: payload.thread_id || null,
          time: formatTime(payload.created_at),
          createdAt: payload.created_at,
        };
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) return prev;
          if (payload.client_temp_id && prev.some((m) => m.id === payload.client_temp_id)) {
            return prev.map((m) =>
              m.id === payload.client_temp_id
                ? { ...m, ...incoming, image: incoming.image && m.image?.localUrl ? { ...incoming.image, localUrl: m.image.localUrl } : incoming.image }
                : m,
            );
          }
          return [...prev, incoming];
        });
      },
      onMessageTranslated: (payload) => {
        const langKey = (payload.target_lang || 'EN').toUpperCase();
        patch(payload.message_id, (m) => ({
          translationId: payload.translation_id || m.translationId,
          engine: payload.engine || m.engine,
          source: payload.source || m.source,
          cacheHit: Boolean(payload.from_cache || payload.engine === 'CACHE'),
          latency: payload.latency_ms ? `${payload.latency_ms}ms` : m.latency,
          edited: Boolean(payload.is_edited),
          failed: payload.status === 'FAILED',
          translations: payload.translated_text
            ? { ...(m.translations || {}), [langKey]: payload.translated_text }
            : m.translations,
        }));
      },
      onTranslationUpdated: (payload) => {
        const langKey = (payload.target_lang || 'EN').toUpperCase();
        patch(payload.message_id, (m) => ({
          translationId: payload.translation_id || m.translationId,
          engine: payload.engine || m.engine,
          source: payload.source || m.source,
          edited: payload.is_edited ?? true,
          failed: payload.status === 'FAILED',
          translations: payload.translated_text
            ? { ...(m.translations || {}), [langKey]: payload.translated_text }
            : m.translations,
        }));
      },
      onClarificationChip: () => {
        // Post-send yellow clarification box disabled per 2026-12-02 UX decision;
        // ambiguity hints are shown pre-send while drafting in ChatArea.
      },
      onGatewayError: (err) => {
        toast(err?.message || 'Lỗi kết nối WebSocket.');
        if (err?.code === 'BUDGET_EXHAUSTED') {
          setMessages((prev) => {
            const idx = [...prev].reverse().findIndex((m) => m.roomId === activeRoomRef.current && m.sender?.id === 'me');
            if (idx === -1) return prev;
            const realIdx = prev.length - 1 - idx;
            return prev.map((m, i) => (i === realIdx ? { ...m, errorMessage: err.message } : m));
          });
        }
        if (err?.code === 'LOCKED' || err?.code === 'UNAUTHORIZED') {
          logout();
        }
      },
    });
  }, [userId, toast, logout]);

  const send = (room, raw, replyTo, thread) => {
    const text = raw.trim();
    const charLen = [...text].length;
    if (charLen < 1) return;
    if (charLen > 5000) {
      toast('Tin nhắn không được vượt quá 5000 ký tự.');
      return;
    }
    const tempId = 'tmp-' + Date.now();
    const optimistic = {
      roomId: room.id,
      id: tempId,
      sender: { id: 'me', name: user?.name || 'Tôi' },
      originalText: text,
      originalLang: settings.lang || user?.lang || 'VI',
      translations: null,
      failed: false,
      aiOff: !aiOn,
      lang: room.lang,
      thread,
      time: now(),
      replyTo: replyTo ? { id: replyTo.id, senderName: replyTo.sender.name, text: replyTo.originalText } : null,
    };
    setMessages((p) => [...p, optimistic]);

    const sent = sendSocketMessage({
      conversation_id: room.id,
      client_temp_id: tempId,
      content: text,
      reply_to_id: replyTo?.id && !String(replyTo.id).startsWith('tmp-') ? replyTo.id : null,
    });
    if (!sent) {
      toast('Chưa kết nối được WebSocket tới máy chủ. Vui lòng thử lại.');
    }
  };

  const retry = async (id) => {
    const msg = messages.find((x) => x.id === id);
    if (!msg?.translationId) {
      toast('Không tìm thấy mã bản dịch (translationId) để thử dịch lại.');
      return;
    }
    patch(id, { failed: false, errorMessage: undefined });
    try {
      const res = await api.retryTranslation(msg.translationId);
      const langKey = (res.target_lang || msg.lang || 'EN').toUpperCase();
      patch(id, (m) => ({
        failed: res.status === 'FAILED',
        engine: res.engine || m.engine,
        source: engineToSource(res.engine || m.engine),
        latency: res.latency_ms ? `${res.latency_ms}ms` : m.latency,
        translations: res.translated_text
          ? { ...(m.translations || {}), [langKey]: res.translated_text }
          : m.translations,
      }));
      toast('Đã thử dịch lại thành công.');
    } catch (err) {
      patch(id, { failed: true, errorMessage: err?.message });
      toast(err?.message || 'Thử dịch lại thất bại.');
    }
  };

  const edit = (id, lang, t) => {
    patch(id, (m) => ({
      edited: true,
      engine: 'USER_EDIT',
      source: 'user_edit',
      translations: { ...(m.translations || {}), [lang]: t },
    }));
    const msg = messages.find((x) => x.id === id);
    api.saveEdit(msg?.translationId || id, lang, t).catch(() => toast('Chưa lưu được phản hồi lên máy chủ'));
    toast('Đã lưu bản dịch hiệu đính.');
  };

  const clarify = (id, opt) => {
    const msg = messages.find((x) => x.id === id);
    patch(id, { clarify: null });
    api.clarify(msg?.clarify?.id || id, opt).catch(() => toast('Chưa gửi được lựa chọn'));
    toast(`Đã làm rõ nội dung: ${opt}`);
  };

  const rate = async (id, score) => {
    const msg = messages.find((x) => x.id === id);
    if (!msg?.translationId) return toast('Chưa có mã bản dịch để đánh giá.');
    patch(id, { userRating: score });
    try {
      await api.rateTranslation(msg.translationId, score);
      toast(`Đã đánh giá bản dịch ${score}/5 sao.`);
    } catch (err) {
      toast(err?.message || 'Không lưu được đánh giá.');
    }
  };

  const submitFeedback = async (id, payload) => {
    const msg = messages.find((x) => x.id === id);
    if (!msg?.translationId) return toast('Chưa có mã bản dịch để gửi phản hồi.');
    try {
      await api.createFeedback({ translation_id: msg.translationId, ...payload });
      toast('Đã gửi phản hồi (PENDING) tới Admin duyệt.');
    } catch (err) {
      toast(err?.message || 'Không gửi được phản hồi.');
    }
  };

  const toggleAI = () => {
    setAiOn(!aiOn);
    toast(aiOn ? 'Đã tắt AI: tin gửi đi sẽ không được dịch' : 'Đã bật AI dịch');
  };

  // T041 (007-image-translation): mỗi file → resize → POST /conversations/:id/images, hiện tin tạm theo client_temp_id.
  const sendImages = async (room, files, { caption, replyTo } = {}) => {
    const t = getUiStrings(settings?.lang || user?.lang);
    const list = [...(files || [])];
    for (let i = 0; i < list.length; i += 1) {
      let resized;
      try {
        resized = await resizeForUpload(list[i]);
      } catch (err) {
        toast(err?.code === 'IMAGE_TOO_LARGE' ? t.imgUploadTooLarge : t.imgUploadInvalid);
        continue;
      }
      const tempId = `tmp-img-${Date.now()}-${i}`;
      const localUrl = URL.createObjectURL(resized.blob);
      const cap = i === 0 ? (caption || '').trim() : '';
      const replyId = i === 0 && replyTo?.id && !String(replyTo.id).startsWith('tmp-') ? replyTo.id : null;
      setMessages((p) => [
        ...p,
        {
          roomId: room.id,
          id: tempId,
          msgType: 'IMAGE',
          image: { localUrl, mime_type: resized.mime_type, width: resized.width, height: resized.height },
          pending: true,
          sender: { id: 'me', name: user?.name || 'Tôi' },
          originalText: cap,
          originalLang: 'UND',
          translations: null,
          failed: false,
          aiOff: !aiOn,
          lang: room.lang,
          thread: null,
          time: now(),
        },
      ]);
      try {
        const res = await sendImageMessage(room.id, resized.blob, {
          caption: cap,
          width: resized.width,
          height: resized.height,
          clientTempId: tempId,
          replyToId: replyId,
        });
        // message_created có thể đã tới trước (đã thay tin tạm) — khi đó không làm gì.
        setMessages((p) =>
          p.some((m) => m.id === res.message_id)
            ? p.filter((m) => m.id !== tempId)
            : p.map((m) =>
                m.id === tempId
                  ? { ...m, id: res.message_id, pending: false, image: { ...m.image, url: res.image?.url }, createdAt: res.created_at }
                  : m,
              ),
        );
      } catch (err) {
        setMessages((p) => p.filter((m) => m.id !== tempId));
        URL.revokeObjectURL(localUrl);
        if (err?.code === 'IMAGE_TOO_LARGE') toast(t.imgUploadTooLarge);
        else if (err?.code === 'INVALID_IMAGE') toast(t.imgUploadInvalid);
        else toast(err?.status === 429 && err?.message ? err.message : t.imgUploadFailed);
      }
    }
  };

  const sendGif = (room, gif) => {
    const m = {
      roomId: room.id,
      id: 'm' + Date.now(),
      sender: { id: 'me', name: user?.name || 'Tôi' },
      originalText: '',
      originalLang: 'VI',
      translations: null,
      gif,
      time: now(),
      thread: null,
    };
    setMessages((p) => [...p, m]);
    api.sendGif(m).catch(() => toast('Chưa gửi được GIF'));
  };

  const changeMode = (nextMode) => {
    setMode(nextMode);
    const display_mode = uiModeToDisplayMode(nextMode);
    if (user) {
      const updatedUser = { ...user, display_mode };
      setUser(updatedUser);
      try {
        if (localStorage.getItem('lc_user')) localStorage.setItem('lc_user', JSON.stringify(updatedUser));
      } catch {}
      api.saveSettings({ display_mode }).catch(() => {});
    }
  };

  const updateSettings = (p) => {
    const n = { ...settings, ...p };
    setSettings(n);
    try {
      localStorage.setItem('lc_settings', JSON.stringify(n));
    } catch {}
    if (p.lang && user) {
      const nextLang = String(p.lang).toUpperCase();
      const updatedUser = { ...user, lang: nextLang };
      setUser(updatedUser);
      try {
        if (localStorage.getItem('lc_user')) localStorage.setItem('lc_user', JSON.stringify(updatedUser));
      } catch {}
    }
    api.saveSettings(n).catch(() => toast('Chưa lưu được cài đặt lên máy chủ'));
  };

  const updateProfile = (d) => {
    const n = { ...user, ...d };
    setUser(n);
    try {
      if (localStorage.getItem('lc_user')) localStorage.setItem('lc_user', JSON.stringify(n));
    } catch {}
    api.saveProfile(d).catch(() => toast('Chưa lưu được hồ sơ lên máy chủ'));
    setModal(null);
    toast('Đã cập nhật hồ sơ');
  };

  const openDm = (id) => {
    setRoomId(id);
    setView('chat');
    setModal(null);
  };

  if (!user) {
    if (authView === 'landing') {
      return (
        <LandingPage
          onGoLogin={() => setAuthView('login')}
          onGoRegister={() => setAuthView('register')}
        />
      );
    }
    return (
      <LoginScreen
        initialTab={authView}
        onLogin={login}
        onBackHome={() => setAuthView('landing')}
      />
    );
  }

  if (user.needs_onboarding) {
    return (
      <OnboardingLanguageModal
        user={user}
        onCompleted={(patchData) => {
          const updated = { ...user, ...patchData };
          setUser(updated);
          if (patchData.lang) {
            const nextSettings = { ...settings, lang: patchData.lang };
            setSettings(nextSettings);
            try {
              localStorage.setItem('lc_settings', JSON.stringify(nextSettings));
            } catch {}
          }
          if (patchData.display_mode) {
            setMode(displayModeToUi(patchData.display_mode));
          }
          try {
            if (localStorage.getItem('lc_user')) localStorage.setItem('lc_user', JSON.stringify(updated));
          } catch {}
        }}
      />
    );
  }

  const room = rooms.find((r) => r.id === roomId) || null;
  const ui = getUiStrings(settings?.lang || user?.lang);

  return (
    <AppCtx.Provider value={{ me: user, openProfile: (id) => setModal({ type: 'profile', id }) }}>
      <div
        data-theme={settings.theme || 'slate'}
        className="flex h-screen w-screen overflow-hidden transition-colors duration-300"
        style={{ backgroundColor: 'var(--bg-app)' }}
      >
        <LeftSidebar
          rooms={rooms}
          activeRoomId={roomId}
          view={view}
          setView={setView}
          role={role}
          user={user}
          onLogout={logout}
          settings={settings}
          onModal={setModal}
          messages={messages}
          onSelectRoom={(id) => {
            setRoomId(id);
            setView('chat');
          }}
        />

        {view === 'admin' && role === 'admin' ? (
          <AdminPortal toast={toast} onGlossaryChanged={loadGlossary} />
        ) : view === 'recap' && CONFIG.FEATURES.recap ? (
          <RecapView onOpenRoom={(id) => { setRoomId(id); setView('chat'); }} />
        ) : room ? (
          <ChatArea
            room={room}
            messages={messages.filter((m) => m.roomId === roomId)}
            send={send}
            onEdit={edit}
            onRetry={retry}
            onClarify={clarify}
            onRate={rate}
            onFeedback={submitFeedback}
            mode={mode}
            setMode={changeMode}
            aiOn={aiOn}
            toggleAI={toggleAI}
            sendGif={sendGif}
            sendImages={sendImages}
            theme={settings.theme || 'slate'}
            onManageMembers={(r) => setModal({ type: 'members', room: r })}
          />
        ) : (
          <main className="flex-1 flex flex-col items-center justify-center text-slate-500 p-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center text-2xl mb-3">
              <i className="fa-regular fa-comments"></i>
            </div>
            <h2 className="text-lg font-bold text-slate-800 mb-1">{ui.noRoomTitle}</h2>
            <p className="text-sm text-slate-500 mb-4 max-w-sm">
              {ui.noRoomDesc}
            </p>
            <button
              onClick={() => setModal({ type: 'create-room' })}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm"
            >
              + {ui.createRoom}
            </button>
          </main>
        )}

        <RightSidebar glossary={glossary} setGlossary={setGlossary} role={role} toast={toast} aiOn={aiOn} />
        <Toast text={toastText} />
        {extConnectOpen && (
          <ExtensionConnectBanner
            token={(() => {
              try {
                return localStorage.getItem('lc_token') || '';
              } catch {
                return '';
              }
            })()}
            user={user}
            apiBaseUrl={CONFIG.API_URL}
            onDismiss={() => setExtConnectOpen(false)}
          />
        )}

        {modal?.type === 'settings' && (
          <SettingsModal
            settings={settings}
            update={updateSettings}
            mode={mode}
            setMode={changeMode}
            aiOn={aiOn}
            toggleAI={toggleAI}
            onClose={() => setModal(null)}
          />
        )}
        {modal?.type === 'profile' && (
          <ProfileModal
            key={modal.id}
            id={modal.id}
            me={user}
            role={role}
            onSave={updateProfile}
            onClose={() => setModal(null)}
            onDm={rooms.some((r) => r.id === modal.id) ? openDm : null}
          />
        )}
        {modal?.type === 'create-room' && (
          <CreateRoomModal onCreate={handleCreateRoom} onClose={() => setModal(null)} />
        )}
        {modal?.type === 'members' && modal.room && (
          <ManageMembersModal
            room={rooms.find((r) => r.id === modal.room.id) || modal.room}
            currentUserId={user?.id}
            onAddMember={async (convId, targetId) => {
              await api.addConversationMember(convId, targetId);
              await loadConversations();
            }}
            onRemoveMember={async (convId, targetId) => {
              await api.removeConversationMember(convId, targetId);
              await loadConversations();
            }}
            onClose={() => setModal(null)}
          />
        )}
      </div>
    </AppCtx.Provider>
  );
}
