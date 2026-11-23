import { useState } from 'react';
import { EMOJI } from '../../data/mockData';

export default function EmojiPicker({ onPick }) {
  const [cat, setCat] = useState('Hay dùng');
  return (
    <div>
      <div className="flex gap-1 mb-2 text-xs font-semibold overflow-x-auto">
        {Object.keys(EMOJI).map(c => (
          <button
            key={c}
            onClick={() => setCat(c)}
            className={`px-2.5 py-1 rounded-full shrink-0 ${cat === c ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-8 gap-0.5">
        {EMOJI[cat].map(e => (
          <button key={e} onClick={() => onPick(e)} className="text-xl h-9 rounded hover:bg-slate-100">
            {e}
          </button>
        ))}
      </div>
    </div>
  );
}
