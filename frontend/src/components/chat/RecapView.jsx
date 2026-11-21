import { useState } from 'react';
import { RECAPS, ROOMS } from '../../data/mockData';

export default function RecapView({ onOpenRoom }) {
  const [open, setOpen] = useState({});

  return (
    <main className="flex-1 flex flex-col h-full bg-slate-50 min-w-0">
      <header className="h-16 px-6 border-b border-slate-200 bg-white flex items-center justify-between shrink-0">
        <h2 className="text-lg font-bold text-slate-900">
          <i className="fa-solid fa-wand-magic-sparkles text-brand-600 mr-2"></i>Tóm tắt AI
        </h2>
        <div className="flex items-center gap-2 text-sm">
          <select className="border border-slate-200 rounded-lg px-2 py-1 text-xs bg-white">
            <option>Từ lần xem cuối</option>
            <option>Hôm nay</option>
            <option>7 ngày qua</option>
          </select>
          <button className="text-slate-600 hover:text-brand-600 text-xs font-semibold flex items-center gap-1.5 px-2 py-1 rounded hover:bg-slate-100">
            <i className="fa-solid fa-gear"></i> Quản lý Recap
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto space-y-5">
          {RECAPS.map(r => {
            const room = ROOMS.find(x => x.id === r.roomId);
            return (
              <section key={r.roomId} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="font-bold text-slate-800 text-sm">
                    # {room.name} <span className="ml-1">{room.flags}</span>
                  </h3>
                  <button onClick={() => onOpenRoom(r.roomId)} className="text-xs font-semibold text-brand-600 hover:bg-brand-50 px-2 py-1 rounded">
                    Mở hội thoại
                  </button>
                </div>
                <div className="px-5 py-3 space-y-4">
                  {r.items.map((it, i) => {
                    const k = r.roomId + i;
                    return (
                      <div key={k} className="flex gap-3">
                        <i className="fa-solid fa-sparkles text-brand-500 mt-1 text-sm"><span className="sr-only">AI</span></i>
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-sm text-slate-900">{it.t}</p>
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${it.tag === 'Việc của bạn' ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-600'}`}>
                              {it.tag}
                            </span>
                          </div>
                          <p className={`text-sm text-slate-600 mt-0.5 leading-relaxed ${open[k] ? '' : 'line-clamp-1'}`}>{it.b}</p>
                          <button onClick={() => setOpen({ ...open, [k]: !open[k] })} className="text-[11px] text-brand-600 font-semibold mt-1">
                            {open[k] ? 'Thu gọn' : 'Xem thêm'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-100 text-xs text-slate-500 flex justify-between">
                  <span>{r.count} tin nhắn đã tóm tắt</span>
                  <span>
                    <i className="fa-regular fa-thumbs-up mr-3 cursor-pointer hover:text-brand-600"></i>
                    <i className="fa-regular fa-thumbs-down cursor-pointer hover:text-red-500"></i>
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
