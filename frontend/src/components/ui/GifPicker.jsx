import { useState, useEffect } from 'react';
import { api } from '../../services/api';

export default function GifPicker({ onPick }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);

  useEffect(() => {
    setList(null);
    let off = false;
    const t = setTimeout(() => {
      api.searchGifs(q)
        .then(r => !off && setList(r))
        .catch(() => !off && setList('err'));
    }, 300);
    return () => { off = true; clearTimeout(t); };
  }, [q]);

  return (
    <div>
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="Tìm GIF (ví dụ: cảm ơn)..."
        className="w-full text-sm border border-slate-200 rounded-lg px-2.5 py-1.5 mb-2 focus:outline-none focus:border-brand-500"
        autoFocus
      />
      <div className="h-52 overflow-y-auto">
        {list === null && (
          <div className="text-center text-slate-400 text-sm pt-16">
            <i className="fa-solid fa-circle-notch fa-spin mr-1.5"></i>Đang tải...
          </div>
        )}
        {list === 'err' && (
          <div className="text-center text-red-600 text-sm pt-16">Không tải được GIF. Thử lại sau.</div>
        )}
        {Array.isArray(list) && !list.length && (
          <div className="text-center text-slate-400 text-sm pt-16">Không có GIF khớp từ khóa.</div>
        )}
        {Array.isArray(list) && (
          <div className="grid grid-cols-2 gap-1.5">
            {list.map(g => (
              <button
                key={g.id}
                onClick={() => onPick(g)}
                className="relative h-20 rounded-lg overflow-hidden hover:ring-2 hover:ring-brand-500"
                title={g.title}
              >
                {g.preview ? (
                  <img src={g.preview} alt={g.title} className="w-full h-full object-cover" />
                ) : (
                  <div className={`w-full h-full bg-gradient-to-br ${g.bg} flex items-center justify-center text-3xl`}>
                    {g.emoji}
                  </div>
                )}
                <span className="absolute bottom-0 inset-x-0 bg-black/45 text-white text-[10px] py-0.5 truncate">
                  {g.title}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="text-[10px] text-slate-400 mt-1.5 text-right">Nguồn GIF: Tenor / Giphy (qua backend)</div>
    </div>
  );
}
