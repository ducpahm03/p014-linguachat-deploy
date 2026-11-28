import { useState } from 'react';
import { api } from '../../services/api';

const LANG_OPTIONS = [
  { code: 'vi', label: 'Tiếng Việt', flag: '🇻🇳', desc: 'Hiển thị & nhận bản dịch sang Tiếng Việt' },
  { code: 'en', label: 'English', flag: '🇺🇸', desc: 'Display & receive translations in English' },
  { code: 'ja', label: '日本語 (Japanese)', flag: '🇯🇵', desc: '日本語で翻訳を受信・表示します' },
];

export default function OnboardingLanguageModal({ user, onCompleted }) {
  const [selected, setSelected] = useState((user?.lang || 'vi').toLowerCase());
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setLoading(true);
    try {
      await api.saveSettings({ lang: selected, display_mode: 'BOTH' });
      onCompleted({
        lang: selected.toUpperCase(),
        display_mode: 'BOTH',
        needs_onboarding: false,
      });
    } catch (error) {
      setErr(error?.message || 'Không lưu được ngôn ngữ ưu tiên. Vui lòng thử lại.');
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-6">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center font-bold">
            LC
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Chào mừng {user?.name || 'bạn'}!</h2>
            <p className="text-xs text-slate-500">Chọn ngôn ngữ ưu tiên trước khi vào phòng chat</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-3 mt-4">
          {LANG_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              onClick={() => setSelected(opt.code)}
              className={`w-full text-left p-3.5 rounded-xl border transition flex items-center gap-3 ${
                selected === opt.code
                  ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                  : 'border-slate-200 hover:border-slate-300 bg-white'
              }`}
            >
              <span className="text-2xl">{opt.flag}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-slate-900">{opt.label}</div>
                <div className="text-xs text-slate-500">{opt.desc}</div>
              </div>
              {selected === opt.code && <i className="fa-solid fa-circle-check text-brand-600"></i>}
            </button>
          ))}

          {err && (
            <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              {err}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-70 text-white font-semibold py-2.5 rounded-xl transition"
          >
            {loading ? 'Đang lưu...' : 'Xác nhận & Bắt đầu trò chuyện'}
          </button>
        </form>
      </div>
    </div>
  );
}
