import { useState } from 'react';
import { api } from '../../services/api';

const SEEDED_DEMO_ACCOUNTS = [
  { role: 'admin', label: 'Quản trị viên', email: 'admin@linguachat.local', password: 'Admin@1234' },
  { role: 'user', label: 'Thành viên (VN)', email: 'user_vi@linguachat.local', password: 'User@1234' },
];

export default function LoginScreen({ onLogin }) {
  const [tab, setTab] = useState('login'); // 'login' | 'register' | 'forgot' | 'reset'
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [preferredLang, setPreferredLang] = useState('vi');
  const [otp, setOtp] = useState('');
  const [newPw, setNewPw] = useState('');
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const switchTab = (next) => {
    setTab(next);
    setErr('');
    setInfo('');
  };

  const submitLogin = (e) => {
    e.preventDefault();
    if (!email.trim() || !pw) return setErr('Nhập email và mật khẩu để tiếp tục.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Email chưa đúng định dạng, ví dụ: ten@congty.vn');
    setErr('');
    setInfo('');
    setLoading(true);
    api
      .login(email.trim().toLowerCase(), pw)
      .then(({ token, user }) => onLogin(user, remember, token))
      .catch((error) => {
        setLoading(false);
        setErr(error?.message || 'Email hoặc mật khẩu không đúng, hoặc không kết nối được máy chủ.');
      });
  };

  const submitRegister = (e) => {
    e.preventDefault();
    if (!displayName.trim()) return setErr('Vui lòng nhập tên hiển thị.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Email chưa đúng định dạng.');
    if (pw.length < 8) return setErr('Mật khẩu phải có tối thiểu 8 ký tự.');
    setErr('');
    setInfo('');
    setLoading(true);
    api
      .register({
        email: email.trim().toLowerCase(),
        password: pw,
        display_name: displayName.trim(),
        preferred_lang: preferredLang,
      })
      .then(({ token, user }) => onLogin(user, remember, token))
      .catch((error) => {
        setLoading(false);
        setErr(error?.message || 'Đăng ký thất bại.');
      });
  };

  const submitForgot = (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Vui lòng nhập email hợp lệ.');
    setErr('');
    setInfo('');
    setLoading(true);
    api
      .forgotPassword(email.trim().toLowerCase())
      .then((res) => {
        setLoading(false);
        setInfo(res?.message || 'Nếu email tồn tại, mã OTP 6 chữ số đã được gửi về hộp thư.');
        setTab('reset');
      })
      .catch((error) => {
        setLoading(false);
        setErr(error?.message || 'Không thể gửi yêu cầu OTP lúc này.');
      });
  };

  const submitReset = (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) return setErr('Mã OTP phải gồm đúng 6 chữ số.');
    if (newPw.length < 8) return setErr('Mật khẩu mới phải có tối thiểu 8 ký tự.');
    setErr('');
    setInfo('');
    setLoading(true);
    api
      .resetPassword({
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
        new_password: newPw,
      })
      .then((res) => {
        setLoading(false);
        setPw('');
        setOtp('');
        setNewPw('');
        setTab('login');
        setInfo(res?.message || 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.');
      })
      .catch((error) => {
        setLoading(false);
        setErr(error?.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.');
      });
  };

  const fill = (a) => {
    setEmail(a.email);
    setPw(a.password);
    setErr('');
    setInfo('');
  };

  const input =
    'w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500';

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
          <p className="text-brand-100 mb-8 max-w-md">
            Dịch hai chiều ngay trong luồng chat, giữ đúng thuật ngữ ngành và ngữ cảnh cuộc trò chuyện.
          </p>
          <div className="bg-white/10 border border-white/20 rounded-2xl p-4 max-w-sm space-y-2.5 text-sm">
            <div>
              <div className="text-[11px] text-brand-100 mb-0.5">Tanaka Ken · 🇯🇵</div>
              ブレーキパッドは同じコンテナです。
            </div>
            <div className="border-t border-white/20 pt-2.5">
              <div className="text-[11px] text-amber-300 mb-0.5">
                <i className="fa-solid fa-star mr-1"></i>Dịch tự động · VI
              </div>
              Má phanh nằm cùng một container.
            </div>
          </div>
        </div>
        <ul className="text-sm text-brand-100 space-y-1.5">
          <li>
            <i className="fa-solid fa-shield-halved w-5"></i>Dịch trong phiên của bạn, không lưu nội dung nhạy cảm
          </li>
          <li>
            <i className="fa-solid fa-book w-5"></i>Từ điển thuật ngữ do quản trị viên quản lý
          </li>
        </ul>
      </div>

      {/* Right panel — form */}
      <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2 mb-6">
            <div className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center font-bold">LC</div>
            <span className="font-bold text-lg">LinguaChat</span>
          </div>

          {/* Mode tabs */}
          <div className="flex gap-2 mb-6 border-b border-slate-200 pb-2 text-sm font-semibold">
            <button
              type="button"
              onClick={() => switchTab('login')}
              className={`px-3 py-1.5 rounded-lg transition ${
                tab === 'login' ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => switchTab('register')}
              className={`px-3 py-1.5 rounded-lg transition ${
                tab === 'register' ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Đăng ký
            </button>
            {(tab === 'forgot' || tab === 'reset') && (
              <span className="px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700">Quên mật khẩu</span>
            )}
          </div>

          {info && (
            <div className="mb-4 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
              <i className="fa-solid fa-circle-check mr-1.5"></i>
              {info}
            </div>
          )}

          {err && (
            <div role="alert" className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              <i className="fa-solid fa-circle-exclamation mr-1.5"></i>
              {err}
            </div>
          )}

          {tab === 'login' && (
            <form onSubmit={submitLogin}>
              <h1 className="text-2xl font-bold text-slate-900">Đăng nhập</h1>
              <p className="text-sm text-slate-500 mt-1 mb-5">Dùng tài khoản doanh nghiệp để vào không gian làm việc.</p>

              <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ten@congty.vn"
                className={input + ' mb-4'}
                autoFocus
              />

              <div className="flex justify-between mb-1">
                <label className="text-sm font-medium text-slate-700" htmlFor="pw">
                  Mật khẩu
                </label>
                <button
                  type="button"
                  onClick={() => switchTab('forgot')}
                  className="text-xs text-brand-600 hover:underline"
                >
                  Quên mật khẩu?
                </button>
              </div>
              <div className="relative mb-3">
                <input
                  id="pw"
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  className={input + ' pr-10'}
                />
                <button
                  type="button"
                  onClick={() => setShow(!show)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  title={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  <i className={`fa-regular ${show ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-600 mb-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="accent-brand-600"
                />{' '}
                Ghi nhớ đăng nhập trên thiết bị này
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-70 text-white font-semibold py-2.5 rounded-lg transition flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <i className="fa-solid fa-circle-notch fa-spin"></i> Đang đăng nhập...
                  </>
                ) : (
                  'Đăng nhập'
                )}
              </button>

              <div className="mt-6 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="text-xs font-semibold text-slate-600 mb-2">Tài khoản seed mẫu (bấm để điền sẵn)</div>
                <div className="grid grid-cols-2 gap-2">
                  {SEEDED_DEMO_ACCOUNTS.map((a) => (
                    <button
                      type="button"
                      key={a.role}
                      onClick={() => fill(a)}
                      className="text-left bg-white border border-slate-200 hover:border-brand-400 rounded-lg p-2 transition"
                    >
                      <div className="text-xs font-bold text-slate-800">{a.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">{a.email}</div>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          )}

          {tab === 'register' && (
            <form onSubmit={submitRegister}>
              <h1 className="text-2xl font-bold text-slate-900">Tạo tài khoản mới</h1>
              <p className="text-sm text-slate-500 mt-1 mb-5">Đăng ký thành viên để tham gia phòng chat đa ngôn ngữ.</p>

              <label className="block text-sm font-medium text-slate-700 mb-1">Tên hiển thị</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Nguyễn Văn An"
                className={input + ' mb-3'}
                autoFocus
              />

              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ten@congty.vn"
                className={input + ' mb-3'}
              />

              <label className="block text-sm font-medium text-slate-700 mb-1">Mật khẩu (tối thiểu 8 ký tự)</label>
              <input
                type={show ? 'text' : 'password'}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="Nhập mật khẩu"
                className={input + ' mb-3'}
              />

              <label className="block text-sm font-medium text-slate-700 mb-1">Ngôn ngữ ưu tiên</label>
              <select
                value={preferredLang}
                onChange={(e) => setPreferredLang(e.target.value)}
                className={input + ' mb-5'}
              >
                <option value="vi">Tiếng Việt (vi)</option>
                <option value="en">English (en)</option>
                <option value="ja">日本語 (ja)</option>
              </select>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-70 text-white font-semibold py-2.5 rounded-lg transition"
              >
                {loading ? 'Đang tạo tài khoản...' : 'Đăng ký & Vào phòng chat'}
              </button>
            </form>
          )}

          {tab === 'forgot' && (
            <form onSubmit={submitForgot}>
              <h1 className="text-2xl font-bold text-slate-900">Quên mật khẩu</h1>
              <p className="text-sm text-slate-500 mt-1 mb-5">Nhập email đã đăng ký để nhận mã OTP 6 chữ số.</p>

              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ten@congty.vn"
                className={input + ' mb-4'}
                autoFocus
              />

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-70 text-white font-semibold py-2.5 rounded-lg transition mb-3"
              >
                {loading ? 'Đang gửi OTP...' : 'Gửi mã OTP'}
              </button>
              <button
                type="button"
                onClick={() => switchTab('login')}
                className="w-full text-sm text-slate-600 hover:text-slate-900 py-1.5"
              >
                ← Quay lại đăng nhập
              </button>
            </form>
          )}

          {tab === 'reset' && (
            <form onSubmit={submitReset}>
              <h1 className="text-2xl font-bold text-slate-900">Đặt lại mật khẩu</h1>
              <p className="text-sm text-slate-500 mt-1 mb-5">Nhập mã OTP 6 chữ số đã gửi về {email} và mật khẩu mới.</p>

              <label className="block text-sm font-medium text-slate-700 mb-1">Mã OTP (6 chữ số)</label>
              <input
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="123456"
                className={input + ' mb-3 tracking-widest font-mono'}
                autoFocus
              />

              <label className="block text-sm font-medium text-slate-700 mb-1">Mật khẩu mới (tối thiểu 8 ký tự)</label>
              <input
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="Nhập mật khẩu mới"
                className={input + ' mb-4'}
              />

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-70 text-white font-semibold py-2.5 rounded-lg transition mb-3"
              >
                {loading ? 'Đang xác nhận...' : 'Xác nhận đặt lại mật khẩu'}
              </button>
              <button
                type="button"
                onClick={() => switchTab('forgot')}
                className="w-full text-sm text-slate-600 hover:text-slate-900 py-1.5"
              >
                Gửi lại OTP
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
