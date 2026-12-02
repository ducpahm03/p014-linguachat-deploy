import {
  Sparkles,
  ShieldCheck,
  BookOpen,
  Globe,
  Zap,
  MessageSquare,
  CheckCircle2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default function LandingPage({ onGoLogin, onGoRegister }) {
  return (
    <div className="h-screen w-screen overflow-y-auto scroll-smooth bg-white text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="LinguaChat" className="w-9 h-9 rounded-xl shadow-sm" />
            <div>
              <div className="text-base font-bold tracking-tight text-slate-900 leading-none">LinguaChat</div>
              <div className="text-[11px] text-slate-400 mt-0.5">linguachat.ai</div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-blue-600 transition">Tính năng</a>
            <a href="#copilot" className="hover:text-blue-600 transition">Trợ lý viết câu</a>
            <a href="#security" className="hover:text-blue-600 transition">An toàn & Riêng tư</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              onClick={onGoLogin}
              className="text-slate-700 hover:text-blue-600 font-semibold"
            >
              Đăng nhập
            </Button>
            <Button
              type="button"
              onClick={onGoRegister}
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm"
            >
              Đăng ký
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50/70 via-white to-white pt-16 pb-20 px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-[640px] rounded-full bg-blue-200/40 blur-3xl"
        />

        <div className="relative z-10 max-w-5xl mx-auto text-center space-y-6">
          <div className="flex justify-center">
            <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100 border border-blue-200 px-3 py-1 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
              Nhắn tin đa ngôn ngữ & Trợ lý viết ngoại ngữ thông minh
            </Badge>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 leading-[1.12]">
            Mỗi người nói tiếng của mình,
            <span className="block text-blue-600 mt-1">cả nhóm vẫn hiểu nhau tức thì.</span>
          </h1>

          <p className="max-w-2xl mx-auto text-base sm:text-lg text-slate-600 leading-relaxed">
            Ứng dụng nhắn tin giúp bạn trò chuyện tự nhiên với đồng nghiệp và đối tác nước ngoài — tự động dịch sang ngôn ngữ của từng người, giữ đúng từ ngữ công việc và gợi ý sửa câu mượt mà trước khi gửi.
          </p>

          {/* Live Product Preview Showcase */}
          <div id="copilot" className="scroll-mt-24 pt-10 max-w-4xl mx-auto text-left">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <span className="ml-2 text-xs font-semibold text-slate-600">
                    Nhóm Dự án Việt – Nhật · 3 thành viên
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  Dịch tức thì
                </span>
              </div>

              <div className="p-6 grid md:grid-cols-2 gap-5 bg-slate-50/40">
                {/* Realtime Bilingual Chat Card */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">Tanaka Ken · 🇯🇵 Tokyo</span>
                    <span className="text-slate-400">10:24</span>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-sm text-slate-700">
                    ブレーキパッドとシャシーの点検は完了しました。
                  </div>
                  <div className="rounded-lg bg-blue-50/70 border border-blue-100 p-3 space-y-1">
                    <div className="text-[11px] font-semibold text-blue-700 flex items-center gap-1">
                      <Zap className="w-3 h-3" /> Tự động dịch sang Tiếng Việt
                    </div>
                    <p className="text-sm font-medium text-slate-900">
                      Đã hoàn tất kiểm tra <span className="font-semibold text-blue-700">má phanh</span> và{' '}
                      <span className="font-semibold text-blue-700">khung gầm</span>.
                    </p>
                  </div>
                </div>

                {/* AI Writing Copilot Card */}
                <div className="rounded-xl border border-indigo-200/80 bg-white p-4 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-indigo-700 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      Trợ lý chuốt câu ngoại ngữ
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                      Lịch sự
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                    <span className="font-semibold text-slate-600">Bạn gõ nháp: </span>
                    Yesterday we check the <span className="text-amber-700 font-semibold">khung gầm</span> VF8, have 2 issue need fix fast
                  </div>
                  <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-3 space-y-1.5">
                    <div className="text-xs font-semibold text-emerald-800 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Gợi ý câu tự nhiên, đúng ngữ pháp
                    </div>
                    <p className="text-sm font-medium text-slate-900">
                      Yesterday, we inspected the VF8 <span className="font-semibold text-emerald-700">chassis</span> and found 2 issues requiring urgent attention.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="scroll-mt-20 py-16 px-6 border-t border-slate-100 bg-white">
        <div className="max-w-5xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
              Trò chuyện đa ngôn ngữ dễ dàng như nhắn tin hàng ngày
            </h2>
            <p className="text-sm sm:text-base text-slate-500 mt-2">
              Không cần sao chép qua lại sang công cụ dịch — mọi tin nhắn đều được dịch mượt và giữ đúng mạch trò chuyện.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <div className="rounded-2xl border border-slate-200 p-6 bg-slate-50/50 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900">Nhắn tin song ngữ tức thì</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Xem linh hoạt bản gốc, bản dịch hoặc cả hai cùng lúc. Bạn cũng có thể chỉnh lại câu dịch ngay khi cần cho sát ý hơn.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 p-6 bg-slate-50/50 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900">Giữ chuẩn từ ngữ công việc</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Tự động dùng đúng bộ từ vựng riêng của công ty — kể cả khi bạn gõ xen tiếng Việt vào giữa câu tiếng Anh hay tiếng Nhật.
              </p>
            </div>

            <div id="security" className="scroll-mt-24 rounded-2xl border border-slate-200 p-6 bg-slate-50/50 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="font-bold text-slate-900">An toàn thông tin cá nhân</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Tự động ẩn số thẻ, số CCCD và mã xác thực trước khi dịch để bảo vệ dữ liệu riêng tư của bạn trên cả Web và tiện ích trình duyệt.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 py-8 px-6 bg-slate-50">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-blue-600" />
            <span className="font-semibold text-slate-700">LinguaChat (linguachat.ai)</span>
            <span>· Nhắn tin đa ngôn ngữ thông minh</span>
          </div>
          <div>© 2026 LinguaChat. Mọi quyền được bảo lưu.</div>
        </div>
      </footer>
    </div>
  );
}
