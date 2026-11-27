import { useState } from 'react';
import { Avatar } from '../ui/Common';
import { CONFIG } from '../../services/api';

export default function LeftSidebar({ rooms, activeRoomId, onSelectRoom, messages, view, setView, role, user, onLogout, settings, onModal }) {
  const [filter, setFilter] = useState('all');
  const last = id => { const m = messages.filter(x => x.roomId === id); return m[m.length - 1]; };
  const list = rooms.filter(r => filter === 'all' || r.type === filter);

  return (
    <aside
      className="w-[300px] flex-col h-full flex-shrink-0 select-none hidden md:flex transition-colors duration-300"
      style={{ backgroundColor: 'var(--bg-sidebar)', borderRight: '1px solid var(--border-main)' }}
    >
      <div
        className="h-16 flex items-center px-5 gap-3 shrink-0"
        style={{ borderBottom: '1px solid var(--border-main)' }}
      >
        <div className="w-8 h-8 rounded-lg bg-brand-600 flex items-center justify-center font-bold text-white shadow-md">LC</div>
        <div>
          <h1 className="font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>
            LinguaChat <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1 py-0.5 rounded ml-1">v1.3</span>
          </h1>
          <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Realtime Enterprise Translation</p>
        </div>
      </div>

      {CONFIG.FEATURES.recap && (
        <div className="px-3 pt-3 shrink-0 space-y-1.5">
          <button
            onClick={() => setView(view === 'recap' ? 'chat' : 'recap')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-semibold transition ${view === 'recap' ? 'bg-brand-600 text-white shadow' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            <i className="fa-solid fa-wand-magic-sparkles"></i> Tóm tắt AI (Recap)
          </button>
          {role === 'admin' && (
            <button
              onClick={() => setView(view === 'admin' ? 'chat' : 'admin')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-semibold transition ${view === 'admin' ? 'bg-brand-600 text-white shadow' : 'text-slate-700 hover:bg-slate-100'}`}
            >
              <i className="fa-solid fa-shield-halved"></i> Admin Portal
            </button>
          )}
        </div>
      )}

      <div className="px-4 pt-3 shrink-0 space-y-2">
        <button
          onClick={() => onModal({ type: 'create-room' })}
          className="w-full py-2 px-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition"
        >
          <i className="fa-solid fa-plus"></i> Tạo phòng chat mới
        </button>
        <div className="flex gap-1 bg-slate-50 p-1 rounded-lg text-xs font-medium text-slate-600 border border-slate-100">
          {[['all', 'Tất cả'], ['group', 'Nhóm'], ['direct', 'Cá nhân']].map(([k, l]) => (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className={`flex-1 py-1.5 rounded-md transition ${filter === k ? 'bg-white text-brand-700 shadow-sm border border-slate-200' : 'hover:bg-slate-100'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1 mt-2">
        {list.length === 0 && (
          <div className="text-center text-xs text-slate-400 py-8 px-4">
            Chưa có phòng chat nào. Bấm <b>+ Tạo phòng chat mới</b> để bắt đầu.
          </div>
        )}
        {list.map(room => {
          const active = view === 'chat' && room.id === activeRoomId;
          const lm = last(room.id);
          const snippet = lm
            ? (lm.gif ? '🎞️ GIF' : lm.sender.id === 'me' ? lm.originalText : (Object.values(lm.translations || {})[0] || lm.originalText || '...'))
            : 'Chưa có tin nhắn';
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
                <div className="flex justify-between items-center mb-0.5">
                  <h4 className={`text-sm font-bold truncate ${active ? 'text-brand-800' : 'text-slate-800'}`}>{room.name}</h4>
                  <span className="text-[10px] text-slate-400">{lm?.time}</span>
                </div>
                <div className="flex items-center gap-1">
                  <p className="text-xs text-brand-600 truncate flex-1">
                    {lm && lm.sender.id !== 'me' && <span className="text-[9px] font-mono bg-brand-100 px-1 rounded mr-1">DỊCH</span>}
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
          title="Xem và sửa hồ sơ"
        >
          <Avatar src={user.avatar} name={user.name} size={40} />
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-800 truncate">{user.name}</div>
            <div className="text-[11px] font-medium text-emerald-600 truncate">
              {role === 'admin' ? 'Quản trị viên' : 'Thành viên'} · Dịch: <b>{settings.lang}</b>
            </div>
          </div>
        </button>
        <button onClick={() => onModal({ type: 'settings' })} title="Cài đặt" className="w-8 h-8 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-white transition">
          <i className="fa-solid fa-gear"></i>
        </button>
        <button onClick={onLogout} title="Đăng xuất" className="w-8 h-8 rounded-lg text-slate-400 hover:text-red-500 hover:bg-white transition">
          <i className="fa-solid fa-right-from-bracket"></i>
        </button>
      </div>
    </aside>
  );
}
