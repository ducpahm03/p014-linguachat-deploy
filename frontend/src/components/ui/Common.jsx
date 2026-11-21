import { THREADS } from '../../data/mockData';

export function Tag({ id }) {
  if (!THREADS[id]) return null;
  return (
    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${THREADS[id].cls}`}>
      {THREADS[id].label}
    </span>
  );
}

export function Toast({ text }) {
  if (!text) return null;
  return (
    <div className="pop fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-sm px-4 py-2 rounded-full shadow-lg flex items-center gap-2">
      <i className="fa-solid fa-circle-check text-emerald-400"></i>{text}
    </div>
  );
}

export function Avatar({ src, name, size = 40, cls = '' }) {
  if (src) {
    return (
      <img
        src={src}
        style={{ width: size, height: size }}
        className={`rounded-full object-cover border border-slate-200 shadow-sm shrink-0 ${cls}`}
        alt={name}
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      className={`rounded-full bg-brand-500 text-white flex items-center justify-center font-bold shadow-sm shrink-0 ${cls}`}
    >
      {(name || '?').trim().charAt(0).toUpperCase()}
    </div>
  );
}

export function Toggle({ on, onChange }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`w-10 h-6 rounded-full p-0.5 transition shrink-0 ${on ? 'bg-brand-600' : 'bg-slate-300'}`}
    >
      <span className={`block w-5 h-5 bg-white rounded-full shadow transition ${on ? 'translate-x-4' : ''}`}></span>
    </button>
  );
}
