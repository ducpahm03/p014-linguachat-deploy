import { useState } from 'react';

export default function ExtensionConnectBanner({ token, user, apiBaseUrl = '', onDismiss }) {
  const [connected, setConnected] = useState(false);

  if (!token || !user) return null;

  const handleConnect = () => {
    const resolvedApiBase = apiBaseUrl || `${window.location.origin}/api/v1`;
    window.postMessage(
      {
        type: 'LINGUACHAT_EXTENSION_AUTH',
        payload: {
          access_token: token,
          api_base_url: resolvedApiBase,
          web_app_url: window.location.origin,
          user: {
            id: user.id,
            email: user.email,
            display_name: user.name || user.display_name,
            preferred_lang: (user.lang || user.preferred_lang || 'vi').toLowerCase(),
            role: (user.role || 'user').toUpperCase(),
            status: 'ACTIVE',
          },
        },
      },
      window.location.origin,
    );
    setConnected(true);
  };

  return (
    <div
      role="dialog"
      aria-label="Kết nối LinguaChat Extension"
      className="fixed bottom-4 right-4 z-50 max-w-sm rounded-2xl border border-brand-200 bg-white p-4 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            {connected ? 'Đã gửi phiên tới Extension!' : 'Kết nối với LinguaChat Extension'}
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            {connected
              ? 'Bạn có thể quay lại tab Telegram, Messenger hoặc Zalo Web để dùng ngay tính năng VIP AI & Glossary.'
              : `Xác nhận đồng bộ phiên đăng nhập của ${user.name || user.email} để mở khóa AI VIP trên trình duyệt.`}
          </p>
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label="Đóng thông báo kết nối Extension"
            onClick={onDismiss}
            className="rounded px-1.5 py-0.5 text-xs text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        )}
      </div>
      <div className="mt-3 flex items-center gap-2">
        {!connected ? (
          <button
            type="button"
            onClick={handleConnect}
            className="flex-1 rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            Kết nối với LinguaChat Extension
          </button>
        ) : (
          <button
            type="button"
            onClick={onDismiss}
            className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            Hoàn tất
          </button>
        )}
      </div>
    </div>
  );
}
