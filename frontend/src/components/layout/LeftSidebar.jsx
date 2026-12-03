import { useState } from 'react';
import { Avatar } from '../ui/Common';
import { CONFIG } from '../../services/api';
import { getUiStrings } from '../../lib/i18n';

export default function LeftSidebar({ rooms, activeRoomId, onSelectRoom, messages, view, setView, role, user, onLogout, settings, onModal }) {
  const [filter, setFilter] = useState('all');
  const ui = getUiStrings(settings?.lang || user?.lang);
  const last = id => { const m = messages.filter(x => x.roomId === id); return m[m.length - 1]; };
  const list = rooms.filter(r => filter === 'all' || r.type === filter);

  return (
    <aside
      className="w-[300px] flex-col h-full flex-shrink-0 select-none hidden md:flex transition-colors duration-300"
      style={{ backgroundColor: 'var(--bg-sidebar)', borderRight: '1px solid var(--border-main)' }}
    >
      <div
        className="h-16 flex items-center px-4 gap-3 shrink-0"
        style={{ borderBottom: '1px solid var(--border-main)' }}
      >
        <img src="/logo.svg" alt="LinguaChat" className="w-9 h-9 rounded-xl shadow-sm shrink-0" />
        <div className="min-w-0">
          <h1 className="font-bold text-base leading-tight tracking-tight" style={{ color: 'var(--text-primary)' }}>
            LinguaChat
          </h1>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{ui.tagline}</p>
        </div>
      </div>

      {CONFIG.FEATURES.recap && (
        <div className="px-3 pt-3 shrink-0 space-y-1.5">
          <button
            onClick={() => setView(view === 'recap' ? 'chat' : 'recap')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-semibold transition ${view === 'recap' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            <i className="fa-solid fa-wand-magic-sparkles"></i> {ui.recap}
          </button>
          {role === 'admin' && (
            <button
              onClick={() => setView(view === 'admin' ? 'chat' : 'admin')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-semibold transition ${view === 'admin' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'}`}
            >
              <i className="fa-solid fa-shield-halved"></i> {ui.adminPortal}
            </button>
          )}
        </div>
      )}

      <div className="px-3 pt-3 shrink-0 space-y-2">
        <button
          onClick={() => onModal({ type: 'create-room' })}
          className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
        >
          <i className="fa-solid fa-plus"></i> {ui.createRoom}
        </button>
        <div className="flex gap-1 bg-slate-100/80 p-1 rounded-lg text-xs font-medium text-slate-600 border border-slate-200/70">
          {[['all', ui.filterAll], ['group', ui.filterGroup], ['direct', ui.filterDirect]].map(([k, l]) => (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className={`flex-1 py-1.5 rounded-md transition ${filter === k ? 'bg-white text-blue-600 font-semibold shadow-sm' : 'hover:text-slate-900'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1 mt-2">
        {list.length === 0 && (
          <div className="text-center text-xs text-slate-400 py-8 px-4">
            {ui.noRoomsHint}
          </div>
        )}
        {list.map(room => {
          const active = view === 'chat' && room.id === activeRoomId;
          const lm = last(room.id);
          const snippet = lm
            ? (lm.gif ? '🎞️ GIF' : lm.sender.id === 'me' ? lm.originalText : (Object.values(lm.translations || {})[0] || lm.originalText || '...'))
            : ui.noMessagesYet;
          return (
            <div
              key={room.id}
              onClick={() => onSelectRoom(room.id)}
              className={`p-3 rounded-xl cursor-pointer transition flex items-start gap-3 border ${active ? 'bg-brand-50 border-brand-200' : 'hover:bg-slate-50 border-transparent'}`}
            >
              <div className="relative flex-shrink-0">
                {room.type === 'group' ? (
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 text-white flex items-center justify-center text-lg shadow-sm">
                    <i className={`fa-solid ${room.name.includes('Logistics') ? 'fa-ship' : 'fa-users'}`}></i>
                  </div>
                ) : (
                  <Avatar src={room.avatar} name={room.name} size={44} />
                )}
                <span className="absolute -bottom-1 -right-1 text-[10px] bg-white rounded-full leading-none">{room.flags}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-center mb-0.5 gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h4 className={`text-sm font-bold truncate ${active ? 'text-brand-800' : 'text-slate-800'}`}>{room.name}</h4>
                    {room.type === 'group' && (
                      <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600" title="Tổng số thành viên">
                        {room.memberList?.length ?? room.members ?? 0}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">{lm?.time}</span>
                </div>
                <div className="flex items-center gap-1">
                  <p className="text-xs text-brand-600 truncate flex-1">
                    {lm && lm.sender.id !== 'me' && <span className="text-[9px] font-mono bg-brand-100 px-1 rounded mr-1">{ui.translatedTag}</span>}
                    {snippet}
                  </p>
                  {room.unread > 0 && !active && (
                    <span className="text-[10px] font-bold bg-red-500 text-white rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">
                      {room.unread}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center gap-3 shrink-0">
        <button
          onClick={() => onModal({ type: 'profile', id: 'me' })}
          className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-lg p-1 -m-1 hover:bg-white transition"
          title={ui.profileTooltip}
        >
          <Avatar src={user.avatar} name={user.name} size={40} />
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-800 truncate">{user.name}</div>
            <div className="text-[11px] font-medium text-emerald-600 truncate">
              {role === 'admin' ? ui.roleAdmin : ui.roleMember} · {ui.translateLabel}: <b>{settings.lang}</b>
            </div>
          </div>
        </button>
        <button onClick={() => onModal({ type: 'settings' })} title={ui.settingsTooltip} className="w-8 h-8 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-white transition">
          <i className="fa-solid fa-gear"></i>
        </button>
        <button onClick={onLogout} title={ui.logoutTooltip} className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-500 hover:bg-white transition">
          <i className="fa-solid fa-right-from-bracket"></i>
        </button>
      </div>
    </aside>
  );
}
