import { useState } from 'react';
import { ACCOUNTS } from '../../data/mockData';
import { api } from '../../services/api';

export default function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = e => {
    e.preventDefault();
    if (!email.trim() || !pw) return setErr('Nhập email và mật khẩu để tiếp tục.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Email chưa đúng định dạng, ví dụ: ten@congty.vn');
    setErr(''); setLoading(true);
    api.login(email.trim().toLowerCase(), pw)
      .then(({ token, user }) => onLogin(user, remember, token))
      .catch(() => { setLoading(false); setErr('Email hoặc mật khẩu không đúng, hoặc không kết nối được máy chủ. Thử lại hoặc dùng tài khoản demo bên dưới.'); });
  };

  const fill = a => { setEmail(a.email); setPw(a.password); setErr(''); };
  const input = 'w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500';

  return (
    <div className="h-screen w-screen flex bg-white">
      {/* Left panel — branding */}
      <div className="hidden lg:flex w-[46%] bg-gradient-to-br from-brand-800 via-brand-700 to-indigo-700 text-white flex-col justify-between p-12">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center font-bold">LC</div>
          <span className="text-xl font-bold">LinguaChat</span>
        </div>
        <div>
          <h2 className="text-3xl font-bold leading-snug mb-3">Mỗi người nói tiếng của mình, cả nhóm vẫn hiểu nhau.</h2>
          <p className="text-brand-100 mb-8 max-w-md">Dịch hai chiều ngay trong luồng chat, giữ đúng thuật ngữ ngành và ngữ cảnh cuộc trò chuyện.</p>
          <div className="bg-white/10 border border-white/20 rounded-2xl p-4 max-w-sm space-y-2.5 text-sm">
            <div>
              <div className="text-[11px] text-brand-100 mb-0.5">Tanaka Ken · 🇯🇵</div>
              ブレーキパッドは同じコンテナです。
            </div>
            <div className="border-t border-white/20 pt-2.5">
              <div className="text-[11px] text-amber-300 mb-0.5"><i className="fa-solid fa-star mr-1"></i>Dịch tự động · VI</div>
              Má phanh nằm cùng một container.
            </div>
          </div>
        </div>
        <ul className="text-sm text-brand-100 space-y-1.5">
          <li><i className="fa-solid fa-shield-halved w-5"></i>Dịch trong phiên của bạn, không lưu nội dung nhạy cảm</li>
          <li><i className="fa-solid fa-book w-5"></i>Từ điển thuật ngữ do quản trị viên quản lý</li>
        </ul>
      </div>

      {/* Right panel — form */}
      <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2 mb-6">
            <div className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center font-bold">LC</div>
            <span className="font-bold text-lg">LinguaChat</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Đăng nhập</h1>
          <p className="text-sm text-slate-500 mt-1 mb-6">Dùng tài khoản doanh nghiệp để vào không gian làm việc.</p>

          <button
            type="button"
            onClick={() => setErr('SSO doanh nghiệp chưa được cấu hình. Vui lòng đăng nhập bằng email.')}
            className="w-full flex items-center justify-center gap-2 border border-slate-300 rounded-lg py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <i className="fa-solid fa-building-shield text-slate-500"></i> Đăng nhập bằng SSO doanh nghiệp
          </button>
          <div className="flex items-center gap-3 my-5 text-xs text-slate-400">
            <span className="flex-1 h-px bg-slate-200"></span>hoặc dùng email<span className="flex-1 h-px bg-slate-200"></span>
          </div>

          <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} placeholder="ten@congty.vn" className={input + ' mb-4'} autoFocus />

          <div className="flex justify-between mb-1">
            <label className="text-sm font-medium text-slate-700" htmlFor="pw">Mật khẩu</label>
            <button type="button" onClick={() => setErr('Liên hệ quản trị viên để đặt lại mật khẩu.')} className="text-xs text-brand-600 hover:underline">Quên mật khẩu?</button>
          </div>
          <div className="relative mb-3">
            <input id="pw" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} placeholder="Nhập mật khẩu" className={input + ' pr-10'} />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700" title={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
              <i className={`fa-regular ${show ? 'fa-eye-slash' : 'fa-eye'}`}></i>
            </button>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-600 mb-4 cursor-pointer">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="accent-brand-600" /> Ghi nhớ đăng nhập trên thiết bị này
          </label>

          {err && (
            <div role="alert" className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              <i className="fa-solid fa-circle-exclamation mr-1.5"></i>{err}
            </div>
          )}

          <button type="submit" disabled={loading} className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-70 text-white font-semibold py-2.5 rounded-lg transition flex items-center justify-center gap-2">
            {loading ? <><i className="fa-solid fa-circle-notch fa-spin"></i> Đang đăng nhập...</> : 'Đăng nhập'}
          </button>

          <div className="mt-6 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="text-xs font-semibold text-slate-600 mb-2">Tài khoản demo (bấm để điền sẵn)</div>
            <div className="grid grid-cols-2 gap-2">
              {ACCOUNTS.map(a => (
                <button
                  type="button"
                  key={a.role}
                  onClick={() => fill(a)}
                  className="text-left bg-white border border-slate-200 hover:border-brand-400 rounded-lg p-2 transition"
                >
                  <div className="text-xs font-bold text-slate-800">{a.role === 'admin' ? 'Quản trị viên' : 'Thành viên'}</div>
                  <div className="text-[11px] text-slate-500 truncate">{a.email}</div>
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
