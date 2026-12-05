// T043 (007-image-translation, US1) — bong bóng tin nhắn ảnh + nút "Dịch ảnh".
import { useContext, useEffect, useState } from 'react';
import { AppCtx } from '../../contexts/AppContext';
import { Avatar } from '../ui/Common';
import { formatUi, getUiStrings } from '../../lib/i18n';
import { fetchMessageImage, translateImage } from '../../services/api';
import ImageTranslationPanel from './ImageTranslationPanel';

const IMAGE_TARGET_LANGS = ['vi', 'en', 'ja'];

function translateErrorText(err, ui) {
  if (err?.status === 429) return formatUi(ui.imgRateLimited, { s: err.retry_after_seconds ?? 60 });
  if (err?.status === 410) return ui.imgExpired;
  if (err?.status === 503) return ui.imgUnavailable;
  return ui.imgTranslateFailed;
}

// Lỗi tạm thời (503 OCR_UNAVAILABLE, mạng, 5xx) mới đáng thử lại; 410/429/4xx thì không.
const isRetryable = (err) => !err?.status || err.status >= 500;

export default function ImageMessageBubble({ msg, onReply }) {
  const ctx = useContext(AppCtx);
  const isMe = msg.sender.id === 'me';
  const userLang = (ctx.me?.lang || 'VI').toUpperCase();
  const ui = getUiStrings(userLang);

  // Tin tạm (đang gửi) dùng blob: URL cục bộ; tin đã lưu tải ảnh có JWT qua fetch.
  const localUrl = msg.image?.localUrl || null;
  const [src, setSrc] = useState(localUrl);
  const [loadError, setLoadError] = useState(null);
  const [expired, setExpired] = useState(false);
  const [state, setState] = useState({ status: 'idle', result: null, error: null });
  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => {
    if (localUrl || msg.pending) return undefined;
    let alive = true;
    fetchMessageImage(msg.id)
      .then((url) => alive && setSrc(url))
      .catch((err) => {
        if (!alive) return;
        if (err?.status === 410) setExpired(true);
        setLoadError(err);
      });
    return () => {
      alive = false;
    };
  }, [msg.id, localUrl, msg.pending]);

  const onTranslate = async () => {
    if (state.result) {
      setPanelOpen((v) => !v);
      return;
    }
    await runTranslate();
  };

  // T067 (US4): cùng một lời gọi cho nút "Dịch ảnh" và nút "Thử lại" sau lỗi tạm thời.
  const runTranslate = async () => {
    setState({ status: 'loading', result: null, error: null });
    const target = userLang.toLowerCase();
    try {
      const result = await translateImage(msg.id, IMAGE_TARGET_LANGS.includes(target) ? target : undefined);
      setState({ status: 'done', result, error: null });
      setPanelOpen(true);
    } catch (err) {
      if (err?.status === 410) setExpired(true);
      setState({ status: 'error', result: null, error: err });
    }
  };

  const caption = (msg.originalText || '').trim();
  const tr = msg.translations && Object.keys(msg.translations).length > 0 ? msg.translations : null;
  const captionTr = caption && tr ? tr[userLang] : null;
  const w = msg.image?.width;
  const h = msg.image?.height;
  const canTranslate = !msg.pending && !expired && state.status !== 'loading';

  return (
    <div className={`flex gap-3 mb-6 group relative ${isMe ? 'justify-end' : 'justify-start'}`}>
      {!isMe && (
        <button onClick={() => ctx.openProfile(msg.sender.id)} className="mt-1 shrink-0" title="Xem hồ sơ">
          <Avatar src={msg.sender.avatar} name={msg.sender.name} />
        </button>
      )}
      <div className={`max-w-[88%] md:max-w-[75%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
        <div className="flex items-center gap-2 mb-1.5 px-1">
          <span className="text-sm font-bold text-slate-700">{isMe ? ctx.me.name : msg.sender.name}</span>
          <span className="text-xs text-slate-400">{msg.time}</span>
        </div>

        <div
          className="relative rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100 max-w-xs"
          style={w && h ? { aspectRatio: `${w} / ${h}`, width: 'min(20rem, 100%)' } : { width: '16rem', minHeight: '8rem' }}
        >
          {src ? (
            <img src={src} alt={caption || ui.imgAttach} className={`w-full h-full object-contain ${msg.pending ? 'opacity-60' : ''}`} />
          ) : (
            <div className="w-full h-full min-h-[8rem] flex items-center justify-center text-slate-400 text-xs">
              {loadError ? (expired ? ui.imgExpired : ui.imgLoadFailed) : <i className="fa-solid fa-image animate-pulse text-2xl"></i>}
            </div>
          )}
          {msg.pending && (
            <span className="absolute inset-0 flex items-center justify-center">
              <i className="fa-solid fa-spinner fa-spin text-white text-xl drop-shadow"></i>
            </span>
          )}
        </div>

        {caption && (
          <div className="mt-1.5 px-3 py-2 rounded-2xl bg-white border border-slate-200 text-sm text-slate-800 max-w-xs break-words">
            <div>{caption}</div>
            {captionTr && <div className="mt-1 pt-1 border-t border-slate-100 text-slate-600">{captionTr}</div>}
          </div>
        )}

        <div className="flex items-center gap-2 mt-1.5 px-1">
          <button
            type="button"
            onClick={onTranslate}
            disabled={!canTranslate}
            className="text-xs font-semibold px-2.5 py-1 rounded-full border border-brand-200 text-brand-700 bg-brand-50 hover:bg-brand-100 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <i className="fa-solid fa-language mr-1"></i>
            {ui.imgTranslate}
          </button>
          {onReply && !msg.pending && (
            <button type="button" onClick={() => onReply(msg)} className="text-xs text-slate-400 hover:text-brand-600" title={ui.replyTooltip}>
              <i className="fa-solid fa-reply"></i>
            </button>
          )}
        </div>

        {state.status === 'loading' && (
          <p className="text-xs text-slate-500 mt-1 px-1" role="status">
            <i className="fa-solid fa-spinner fa-spin mr-1"></i>
            {ui.imgTranslating}
          </p>
        )}
        {state.status === 'error' && (
          <div className="flex items-center gap-2 mt-1 px-1">
            <p className="text-xs text-red-600" role="alert">
              {translateErrorText(state.error, ui)}
            </p>
            {isRetryable(state.error) && !expired && (
              <button
                type="button"
                onClick={runTranslate}
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                <i className="fa-solid fa-rotate-right mr-1"></i>
                {ui.imgRetry}
              </button>
            )}
          </div>
        )}
        {state.result && panelOpen && <ImageTranslationPanel result={state.result} imageUrl={src} lang={userLang} />}
      </div>
      {isMe && (
        <button onClick={() => ctx.openProfile('me')} className="mt-1 shrink-0">
          <Avatar src={ctx.me.avatar} name={ctx.me.name} />
        </button>
      )}
    </div>
  );
}
