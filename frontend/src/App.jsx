import { useState, useEffect } from 'react';
import { AppCtx } from './contexts/AppContext';
import { U, ROOMS, INITIAL_MESSAGES, GLOSSARY0 } from './data/mockData';
import { api, connectSocket, CONFIG } from './services/api';
import { Toast } from './components/ui/Common';
import LoginScreen from './components/auth/LoginScreen';
import LeftSidebar from './components/layout/LeftSidebar';
import RightSidebar from './components/layout/RightSidebar';
import ChatArea from './components/chat/ChatArea';
import RecapView from './components/chat/RecapView';
import SettingsModal from './components/modals/SettingsModal';
import ProfileModal from './components/modals/ProfileModal';

export default function App() {
  const [roomId, setRoomId] = useState('room-1');
  const [view, setView] = useState('chat');
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [glossary, setGlossary] = useState(GLOSSARY0);
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('lc_user')); } catch { return null; }
  });
  const role = user?.role;

  const login = (u, remember, token) => {
    setUser(u);
    try {
      localStorage.setItem('lc_token', token || '');
      remember ? localStorage.setItem('lc_user', JSON.stringify(u)) : localStorage.removeItem('lc_user');
    } catch {}
  };
  const logout = () => {
    api.logout().catch(() => {});
    setUser(null); setView('chat'); setRoomId('room-1');
    try { localStorage.removeItem('lc_user'); localStorage.removeItem('lc_token'); } catch {}
  };

  const [mode, setMode] = useState('both');
  const [aiOn, setAiOn] = useState(true);
  const [modal, setModal] = useState(null);
  const [settings, setSettings] = useState(() => {
    const d = { lang: 'VI', notify: true, sound: true, privacy: true };
    try { return { ...d, ...(JSON.parse(localStorage.getItem('lc_settings')) || {}) }; } catch { return d; }
  });
  const [toastText, setToastText] = useState('');
  const toast = t => { setToastText(t); setTimeout(() => setToastText(''), 2200); };

  const patch = (id, fn) => setMessages(p => p.map(m => m.id === id ? { ...m, ...(typeof fn === 'function' ? fn(m) : fn) } : m));
  const now = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  // WebSocket realtime
  useEffect(() => {
    if (!user) return;
    return connectSocket(ev => {
      if (ev.type === 'message.new') setMessages(p => p.some(m => m.id === ev.message.id) ? p : [...p, ev.message]);
      if (ev.type === 'message.patch') patch(ev.id, ev.patch);
    });
  }, [user]);

  const runTranslate = (m, forceFail) => {
    patch(m.id, { failed: false, aiOff: false });
    api.translate(m, m.lang || 'EN', { forceFail })
      .then(r => patch(m.id, r))
      .catch(() => patch(m.id, { failed: true }));
  };

  const send = (room, raw, replyTo, thread) => {
    const forceFail = raw.includes('/fail');
    const text = raw.replace('/fail', '').trim() || raw;
    const m = {
      roomId: room.id, id: 'm' + Date.now(), sender: U.me, originalText: text,
      originalLang: 'VI', translations: null, failed: false, aiOff: !aiOn,
      lang: room.lang, thread, time: now(),
      replyTo: replyTo ? { senderName: replyTo.sender.name, text: replyTo.originalText } : null,
    };
    setMessages(p => [...p, m]);
    if (aiOn) runTranslate(m, forceFail);
  };

  const retry = id => runTranslate(messages.find(x => x.id === id));
  const edit = (id, lang, t) => {
    patch(id, m => ({ edited: true, translations: { ...(m.translations || {}), [lang]: t } }));
    api.saveEdit(id, lang, t).catch(() => toast('Chưa lưu được phản hồi lên máy chủ'));
    toast('Đã lưu. Phản hồi gửi về hệ thống học thuật ngữ');
  };
  const clarify = (id, opt) => {
    patch(id, { clarify: null });
    api.clarify(id, opt).catch(() => toast('Chưa gửi được lựa chọn'));
    toast(`AI đã cập nhật bản dịch theo: ${opt}`);
  };
  const toggleAI = () => {
    setAiOn(!aiOn);
    toast(aiOn ? 'Đã tắt AI: tin gửi đi sẽ không được dịch' : 'Đã bật AI dịch');
  };
  const sendGif = (room, gif) => {
    const m = { roomId: room.id, id: 'm' + Date.now(), sender: U.me, originalText: '', originalLang: 'VI', translations: null, gif, time: now(), thread: null };
    setMessages(p => [...p, m]);
    api.sendGif(m).catch(() => toast('Chưa gửi được GIF'));
  };
  const updateSettings = p => {
    const n = { ...settings, ...p }; setSettings(n);
    try { localStorage.setItem('lc_settings', JSON.stringify(n)); } catch {}
    api.saveSettings(n).catch(() => toast('Chưa lưu được cài đặt lên máy chủ'));
  };
  const updateProfile = d => {
    const n = { ...user, ...d }; setUser(n);
    try { if (localStorage.getItem('lc_user')) localStorage.setItem('lc_user', JSON.stringify(n)); } catch {}
    api.saveProfile(d).catch(() => toast('Chưa lưu được hồ sơ lên máy chủ'));
    setModal(null); toast('Đã cập nhật hồ sơ');
  };
  const openDm = id => { setRoomId('user-' + id); setView('chat'); setModal(null); };

  if (!user) return <LoginScreen onLogin={login} />;

  const room = ROOMS.find(r => r.id === roomId);

  return (
    <AppCtx.Provider value={{ me: user, openProfile: id => setModal({ type: 'profile', id }) }}>
      <div data-theme={settings.theme || 'slate'} className="flex h-screen w-screen overflow-hidden transition-colors duration-300" style={{ backgroundColor: 'var(--bg-app)' }}>
        <LeftSidebar
          rooms={ROOMS} activeRoomId={roomId} view={view} setView={setView}
          role={role} user={user} onLogout={logout} settings={settings} onModal={setModal}
          messages={messages} onSelectRoom={id => { setRoomId(id); setView('chat'); }}
        />

        {view === 'recap' && CONFIG.FEATURES.recap
          ? <RecapView onOpenRoom={id => { setRoomId(id); setView('chat'); }} />
          : <ChatArea
              room={room} messages={messages.filter(m => m.roomId === roomId)}
              send={send} onEdit={edit} onRetry={retry} onClarify={clarify}
              mode={mode} setMode={setMode} aiOn={aiOn} toggleAI={toggleAI} sendGif={sendGif}
              theme={settings.theme || 'slate'}
            />
        }

        <RightSidebar glossary={glossary} setGlossary={setGlossary} role={role} toast={toast} aiOn={aiOn} />
        <Toast text={toastText} />

        {modal?.type === 'settings' && (
          <SettingsModal settings={settings} update={updateSettings} mode={mode} setMode={setMode} aiOn={aiOn} toggleAI={toggleAI} onClose={() => setModal(null)} />
        )}
        {modal?.type === 'profile' && (
          <ProfileModal key={modal.id} id={modal.id} me={user} role={role} onSave={updateProfile} onClose={() => setModal(null)}
            onDm={ROOMS.some(r => r.id === 'user-' + modal.id) ? openDm : null} />
        )}
      </div>
    </AppCtx.Provider>
  );
}
