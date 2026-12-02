import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  KeyRound,
} from 'lucide-react';
import { api, CONFIG } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const REGISTER_LANGS = [
  { code: 'vi', label: 'Tiếng Việt (VI)' },
  { code: 'en', label: 'English (EN)' },
  { code: 'ja', label: '日本語 (JA)' },
];

export default function LoginScreen({ onLogin, initialTab = 'login', onBackHome }) {
  const [tab, setTab] = useState(initialTab); // 'login' | 'register' | 'forgot' | 'reset'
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
  const googleBtnRef = useRef(null);

  useEffect(() => {
    setTab(initialTab);
    setErr('');
    setInfo('');
  }, [initialTab]);

  const handleGoogleCredential = useCallback(
    (response) => {
      if (!response?.credential) return;
      setErr('');
      setInfo('');
      setLoading(true);
      api
        .googleLogin(response.credential)
        .then(({ token, user }) => onLogin(user, remember, token))
        .catch((error) => {
          setLoading(false);
          setErr(error?.message || 'Đăng nhập bằng Google thất bại.');
        });
    },
    [onLogin, remember],
  );

  useEffect(() => {
    if (tab !== 'login' || !CONFIG?.GOOGLE_CLIENT_ID) return;

    let timer = null;
    const initGsi = () => {
      const gsi = window.google?.accounts?.id;
      if (!gsi || !googleBtnRef.current) return false;
      gsi.initialize({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
      });
      googleBtnRef.current.innerHTML = '';
      gsi.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 360,
        text: 'continue_with',
        locale: 'vi',
      });
      return true;
    };

    if (!initGsi()) {
      timer = setInterval(() => {
        if (initGsi()) {
          clearInterval(timer);
          timer = null;
        }
      }, 250);
    }

    return () => {
      if (timer) clearInterval(timer);
    };
  }, [tab, handleGoogleCredential]);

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
    if (!displayName.trim()) return setErr('Vui lòng nhập họ tên hiển thị.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr('Email chưa đúng định dạng, ví dụ: ten@congty.vn');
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
        setErr(error?.message || 'Đăng ký thất bại. Email có thể đã tồn tại.');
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

  return (
    <div className="min-h-screen h-screen w-screen overflow-y-auto bg-gradient-to-b from-blue-50/60 via-slate-50 to-slate-100 flex flex-col">
      {/* Top bar with Back to Home & Brand */}
      <header className="w-full max-w-5xl mx-auto px-6 h-16 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <img src="/logo.svg" alt="LinguaChat" className="w-8 h-8 rounded-lg shadow-sm" />
          <span className="font-bold text-lg tracking-tight text-slate-900">LinguaChat</span>
        </div>
        {onBackHome && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBackHome}
            className="text-slate-600 hover:text-blue-600"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            Về trang chủ
          </Button>
        )}
      </header>

      {/* Centered Auth Container */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md space-y-4">
          {/* Primary Auth Card (Email Login / Register / Forgot / Reset) */}
          <Card className="border-slate-200/90 shadow-lg bg-white">
            <CardHeader className="space-y-3 pb-4">
              {(tab === 'login' || tab === 'register') && (
                <div role="tablist" className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 border border-slate-200/70">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'login'}
                    onClick={() => switchTab('login')}
                    className={`py-2 text-xs font-semibold rounded-md transition ${
                      tab === 'login'
                        ? 'bg-white text-blue-600 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Đăng nhập
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'register'}
                    onClick={() => switchTab('register')}
                    className={`py-2 text-xs font-semibold rounded-md transition ${
                      tab === 'register'
                        ? 'bg-white text-blue-600 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Đăng ký
                  </button>
                </div>
              )}

              <div className="text-center pt-1">
                <CardTitle className="text-2xl text-slate-900">
                  {tab === 'login' && 'Đăng nhập'}
                  {tab === 'register' && 'Đăng ký'}
                  {tab === 'forgot' && 'Quên mật khẩu'}
                  {tab === 'reset' && 'Đặt lại mật khẩu'}
                </CardTitle>
                <CardDescription className="mt-1.5">
                  {tab === 'login' && 'Nhập email và mật khẩu để truy cập không gian làm việc của bạn.'}
                  {tab === 'register' && 'Đăng ký nhanh với email và ngôn ngữ ưu tiên của bạn.'}
                  {tab === 'forgot' && 'Nhập email đã đăng ký để nhận mã OTP 6 chữ số.'}
                  {tab === 'reset' && `Nhập mã OTP 6 chữ số đã gửi về ${email} và mật khẩu mới.`}
                </CardDescription>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {info && (
                <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{info}</span>
                </div>
              )}

              {err && (
                <div
                  role="alert"
                  className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{err}</span>
                </div>
              )}

              {/* LOGIN FORM (Email + Password) */}
              {tab === 'login' && (
                <form onSubmit={submitLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ten@congty.vn"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="pw">Mật khẩu</Label>
                      <button
                        type="button"
                        onClick={() => switchTab('forgot')}
                        className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                      >
                        Quên mật khẩu?
                      </button>
                    </div>
                    <div className="relative">
                      <Input
                        id="pw"
                        type={show ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={pw}
                        onChange={(e) => setPw(e.target.value)}
                        placeholder="Nhập mật khẩu"
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShow(!show)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        title={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      >
                        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      className="rounded border-slate-300 accent-blue-600"
                    />
                    Ghi nhớ đăng nhập trên thiết bị này
                  </label>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang đăng nhập...
                      </>
                    ) : (
                      'Đăng nhập'
                    )}
                  </Button>
                </form>
              )}

              {/* REGISTER FORM */}
              {tab === 'register' && (
                <form onSubmit={submitRegister} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="reg-name">Họ và tên hiển thị</Label>
                    <Input
                      id="reg-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Nguyễn Văn An"
                      autoFocus
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-email">Email</Label>
                    <Input
                      id="reg-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ten@congty.vn"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reg-pw">Mật khẩu (tối thiểu 8 ký tự)</Label>
                    <div className="relative">
                      <Input
                        id="reg-pw"
                        type={show ? 'text' : 'password'}
                        value={pw}
                        onChange={(e) => setPw(e.target.value)}
                        placeholder="Nhập mật khẩu"
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShow(!show)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        title={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      >
                        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Ngôn ngữ ưu tiên</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {REGISTER_LANGS.map((l) => (
                        <button
                          key={l.code}
                          type="button"
                          onClick={() => setPreferredLang(l.code)}
                          className={`py-2 px-2 rounded-lg text-xs font-semibold border transition ${
                            preferredLang === l.code
                              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang tạo tài khoản...
                      </>
                    ) : (
                      'Đăng ký'
                    )}
                  </Button>
                </form>
              )}

              {/* FORGOT PASSWORD FORM */}
              {tab === 'forgot' && (
                <form onSubmit={submitForgot} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="forgot-email">Email</Label>
                    <Input
                      id="forgot-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ten@congty.vn"
                      autoFocus
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang gửi OTP...
                      </>
                    ) : (
                      'Gửi mã OTP'
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => switchTab('login')}
                    className="w-full text-slate-600"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Quay lại đăng nhập
                  </Button>
                </form>
              )}

              {/* RESET PASSWORD FORM */}
              {tab === 'reset' && (
                <form onSubmit={submitReset} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="reset-otp">Mã OTP (6 chữ số)</Label>
                    <Input
                      id="reset-otp"
                      type="text"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="123456"
                      className="tracking-[0.35em] font-mono text-center text-base"
                      autoFocus
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="reset-pw">Mật khẩu mới (tối thiểu 8 ký tự)</Label>
                    <Input
                      id="reset-pw"
                      type="password"
                      value={newPw}
                      onChange={(e) => setNewPw(e.target.value)}
                      placeholder="Nhập mật khẩu mới"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang xác nhận...
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-4 h-4" />
                        Xác nhận đặt lại mật khẩu
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => switchTab('forgot')}
                    className="w-full text-slate-600"
                  >
                    Gửi lại OTP
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Separate Google Sign-In Card (decoupled from Email login) */}
          {tab === 'login' && (
            <Card className="border-slate-200/90 shadow-sm bg-white">
              <CardContent className="p-4 space-y-2.5">
                <div className="text-center text-xs font-semibold text-slate-500">
                  Hoặc tiếp tục nhanh bằng Google
                </div>
                {CONFIG?.GOOGLE_CLIENT_ID ? (
                  <div ref={googleBtnRef} data-testid="google-signin-container" className="flex justify-center" />
                ) : (
                  <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
                    Tính năng đăng nhập bằng Google hiện chưa được kích hoạt.
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <p className="text-center text-[11px] text-slate-400 pt-1">
            © 2026 LinguaChat · An toàn tài khoản & bảo vệ thông tin cá nhân
          </p>
        </div>
      </main>
    </div>
  );
}
