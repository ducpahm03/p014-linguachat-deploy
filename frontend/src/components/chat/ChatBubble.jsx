import { useState, useContext } from 'react';
import { AppCtx } from '../../contexts/AppContext';
import { Avatar, Tag } from '../ui/Common';
import { getUiStrings } from '../../lib/i18n';
import ImageMessageBubble from './ImageMessageBubble';

const LANG_LABELS = {
  VI: 'Tiếng Việt',
  EN: 'Tiếng Anh',
  JA: 'Tiếng Nhật',
  KO: 'Tiếng Hàn',
  ZH: 'Tiếng Trung',
  DE: 'Tiếng Đức',
  UND: 'Gốc',
};

const CLARIFY_LABELS = {
  MULTI_MEANING: 'Câu này có thể hiểu theo nhiều nghĩa — chọn ý đúng:',
  AMBIGUOUS: 'Câu này hơi mơ hồ — vui lòng làm rõ ý:',
};

function formatClarifyTitle(raw) {
  if (!raw) return 'Vui lòng làm rõ ý của câu này:';
  return CLARIFY_LABELS[String(raw).toUpperCase()] || raw;
}

function getSourceBadge(msg) {
  if (msg.failed) {
    return {
      label: 'FAILED',
      cls: 'bg-red-100 text-red-700 border border-red-200',
      icon: 'fa-triangle-exclamation',
    };
  }
  const engine = (msg.engine || '').toUpperCase();
  const source = (msg.source || '').toLowerCase();

  if (msg.edited || engine === 'USER_EDIT' || source === 'user_edit') {
    return {
      label: 'USER_EDIT',
      cls: 'bg-purple-100 text-purple-700 border border-purple-200',
      icon: 'fa-pen',
    };
  }
  if (msg.cacheHit || engine === 'CACHE' || source === 'cache') {
    return {
      label: 'CACHE',
      cls: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
      icon: 'fa-bolt',
    };
  }
  if (engine === 'MT_FALLBACK' || source === 'fallback') {
    return {
      label: 'FALLBACK',
      cls: 'bg-amber-100 text-amber-800 border border-amber-200',
      icon: 'fa-shield-halved',
    };
  }
  return {
    label: 'AI',
    cls: 'bg-brand-100 text-brand-700 border border-brand-200',
    icon: 'fa-star',
  };
}

function GifBubble({ msg, isMe }) {
  const ctx = useContext(AppCtx);
  const g = msg.gif;
  return (
    <div className={`flex gap-3 mb-6 ${isMe ? 'justify-end' : 'justify-start'}`}>
      {!isMe && (
        <button onClick={() => ctx.openProfile(msg.sender.id)} className="mt-1 shrink-0" title="Xem hồ sơ">
          <Avatar src={msg.sender.avatar} name={msg.sender.name} />
        </button>
      )}
      <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
        <div className="flex items-center gap-2 mb-1.5 px-1">
          <span className="text-sm font-bold text-slate-700">{isMe ? ctx.me.name : msg.sender.name}</span>
          <span className="text-xs text-slate-400">{msg.time}</span>
        </div>
        <div className="w-56 h-40 rounded-2xl overflow-hidden border border-slate-200 shadow-sm relative">
          {g.url ? (
            <img src={g.url} alt={g.title} className="w-full h-full object-cover" />
          ) : (
            <div className={`w-full h-full bg-gradient-to-br ${g.bg} flex items-center justify-center text-6xl`}>{g.emoji}</div>
          )}
          <span className="absolute top-2 left-2 text-[10px] font-bold bg-black/50 text-white px-1.5 py-0.5 rounded">GIF</span>
        </div>
      </div>
      {isMe && (
        <button onClick={() => ctx.openProfile('me')} className="mt-1 shrink-0">
          <Avatar src={ctx.me.avatar} name={ctx.me.name} />
        </button>
      )}
    </div>
  );
}

export default function ChatBubble({ msg, mode, onReply, onEdit, onRetry, onClarify, onRate, onFeedback }) {
  const isMe = msg.sender.id === 'me';
  const ctx = useContext(AppCtx);
  const [swapped, setSwapped] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [editErr, setEditErr] = useState('');
  const [showFeedback, setShowFeedback] = useState(false);
  const [fbType, setFbType] = useState('TERM_ERROR');
  const [fbComment, setFbComment] = useState('');
  const [fbSuggested, setFbSuggested] = useState('');
  const [clarifyInput, setClarifyInput] = useState('');

  if (msg.gif) return <GifBubble msg={msg} isMe={isMe} />;
  if (msg.msgType === 'IMAGE') return <ImageMessageBubble msg={msg} onReply={onReply} />;

  const userLang = (ctx.me?.lang || msg.lang || 'EN').toUpperCase();
  const ui = getUiStrings(userLang);
  const origLang = (msg.originalLang || 'VI').toUpperCase();
  const tr = msg.translations && Object.keys(msg.translations).length > 0 ? msg.translations : null;

  const tLang = tr ? (tr[userLang] ? userLang : Object.keys(tr)[0]) : userLang;
  const tText = tr ? (tr[tLang] ?? Object.values(tr)[0] ?? '') : '';

  // Translation is not expected for sender's own message (unless translated), non-linguistic messages, or same-language messages
  const noTranslationExpected =
    origLang === 'UND' ||
    (isMe && !tr && !msg.failed) ||
    (!isMe && origLang === userLang && !tr && !msg.failed);

  // Per-message Toggle overrides room/user display mode (FR-005: Toggle > Room > Personal)
  const effectiveSingleOrig = (mode === 'orig' && !swapped) || (mode === 'trans' && swapped);
  const effectiveSingleTrans = (mode === 'trans' && !swapped) || (mode === 'orig' && swapped);

  const showOriginalBlock =
    mode === 'both'
      ? true
      : effectiveSingleOrig || (!tText && !msg.failed);
  const showTranslatedBlock =
    !noTranslationExpected &&
    (mode === 'both' ? true : effectiveSingleTrans && Boolean(tText || msg.failed));

  const badge = getSourceBadge(msg);
  const top = mode === 'both' && swapped
    ? [tText || msg.originalText, tLang, badge.label]
    : [msg.originalText, origLang, ui.originalBadge];
  const bot = mode === 'both' && swapped
    ? [msg.originalText, origLang, ui.originalBadge]
    : [tText, tLang, badge.label];

  const copy = () =>
    navigator.clipboard?.writeText(tText || msg.originalText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });

  const startEdit = () => {
    setDraft(tText);
    setEditErr('');
    setEditing(true);
  };

  const saveEdit = () => {
    const trimmed = draft.trim();
    const len = [...trimmed].length;
    if (len < 1 || len > 5000) {
      setEditErr('Nội dung bản dịch sửa phải từ 1 đến 5000 ký tự.');
      return;
    }
    setEditErr('');
    onEdit(msg.id, tLang, trimmed);
    setEditing(false);
  };

  const submitCustomClarify = () => {
    const trimmed = clarifyInput.trim();
    const len = [...trimmed].length;
    if (len < 1 || len > 1000) return;
    onClarify(msg.id, trimmed);
    setClarifyInput('');
  };

  return (
    <div className={`flex gap-3 mb-6 group relative ${isMe ? 'justify-end' : 'justify-start'}`}>
      {!isMe && (
        <button onClick={() => ctx.openProfile(msg.sender.id)} className="mt-1 shrink-0" title="Xem hồ sơ">
          <Avatar src={msg.sender.avatar} name={msg.sender.name} />
        </button>
      )}
      <div className={`max-w-[88%] md:max-w-[75%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
        {pinned && (
          <div className="text-[11px] text-brand-600 font-bold mb-1 flex items-center gap-1 bg-brand-50 px-2 py-0.5 rounded-full border border-brand-200">
            <i className="fa-solid fa-thumbtack"></i> {ui.pinnedTag}
          </div>
        )}
        <div className="flex items-center gap-2 mb-1.5 px-1 flex-wrap">
          <button
            onClick={() => ctx.openProfile(isMe ? 'me' : msg.sender.id)}
            className="text-sm font-bold text-slate-700 hover:text-brand-600 hover:underline"
          >
            {isMe ? ctx.me.name : msg.sender.name}
          </button>
          <span className="text-xs text-slate-400">{msg.time}</span>
          <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-mono uppercase">
            {ui.langNames?.[origLang] || LANG_LABELS[origLang] || origLang}
          </span>
          <Tag id={msg.thread} />
        </div>

        <div className="relative w-full">
          {/* Hover action buttons */}
          <div
            className={`absolute -top-4 ${isMe ? 'left-0 -translate-x-4' : 'right-0 translate-x-4'} opacity-0 group-hover:opacity-100 transition-opacity bg-white border border-slate-200 shadow-md rounded-lg flex items-center p-1 gap-1 z-10`}
          >
            <button
              onClick={() => onReply(msg)}
              className="w-8 h-8 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded"
              title={ui.replyTooltip}
            >
              <i className="fa-solid fa-reply"></i>
            </button>
            <button
              onClick={copy}
              className="w-8 h-8 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded"
              title={ui.copyTooltip}
            >
              {copied ? <i className="fa-solid fa-check text-emerald-500"></i> : <i className="fa-regular fa-copy"></i>}
            </button>
            <button
              onClick={() => setPinned(!pinned)}
              className={`w-8 h-8 rounded ${pinned ? 'text-brand-600 bg-brand-50' : 'text-slate-400 hover:text-brand-600 hover:bg-brand-50'}`}
              title={ui.pinTooltip}
            >
              <i className="fa-solid fa-thumbtack"></i>
            </button>
          </div>

          <div
            className={`rounded-2xl border shadow-sm overflow-hidden bg-white ${
              isMe ? 'border-brand-200 rounded-tr-none' : 'border-slate-200 rounded-tl-none'
            }`}
          >
            {/* Reply reference */}
            {msg.replyTo && (
              <div className="mx-3 mt-3 mb-1 p-2 bg-slate-100 border-l-4 border-brand-400 rounded-r text-xs">
                <div className="font-bold text-brand-700">{msg.replyTo.senderName}</div>
                <div className="text-slate-600 truncate">{msg.replyTo.text}</div>
              </div>
            )}

            {/* Top / Original text section */}
            {showOriginalBlock && (
              <div className={`p-3.5 bg-slate-50/70 ${showTranslatedBlock ? 'border-b border-slate-200/80' : ''}`}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 font-mono">
                    {top[2]} • {top[1]}
                  </span>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap break-words">{top[0]}</p>
              </div>
            )}

            {/* Translation section */}
            {showTranslatedBlock && (
              <div className="p-3.5 bg-brand-50/40">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded font-mono ${badge.cls}`}>
                      <i className={`fa-solid ${badge.icon} mr-1`}></i>
                      {bot[2]} • {bot[1]}
                    </span>
                  </div>
                  {msg.latency && <span className="text-[10px] text-slate-400 font-mono">{msg.latency}</span>}
                </div>

                {msg.failed ? (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-xs text-red-700 flex items-center justify-between gap-2">
                    <span>
                      <i className="fa-solid fa-triangle-exclamation mr-1.5"></i>
                      {msg.errorMessage || 'Dịch thất bại. Tin nhắn gốc vẫn được hiển thị.'}
                    </span>
                    {msg.translationId && (
                      <button
                        type="button"
                        onClick={() => onRetry(msg.id)}
                        className="shrink-0 font-semibold bg-white border border-red-200 px-2.5 py-1 rounded hover:bg-red-100"
                      >
                        Thử dịch lại
                      </button>
                    )}
                  </div>
                ) : msg.aiOff && !tr ? (
                  <div className="bg-slate-100 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-600 flex items-center justify-between gap-2">
                    <span>
                      <i className="fa-solid fa-power-off mr-1.5"></i>Tin này chưa được dịch vì AI đang tắt.
                    </span>
                  </div>
                ) : editing ? (
                  <div className="space-y-2">
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={3}
                      maxLength={5000}
                      className="w-full text-sm border border-brand-300 rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-brand-500"
                      autoFocus
                    />
                    {editErr && <div className="text-xs text-red-600">{editErr}</div>}
                    <div className="flex justify-end gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="px-2 py-1 text-slate-500 hover:bg-white rounded"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={saveEdit}
                        className="px-3 py-1 bg-brand-600 text-white rounded font-semibold"
                      >
                        Lưu bản dịch
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm font-medium text-slate-900 leading-relaxed whitespace-pre-wrap break-words">
                    {bot[0] || (
                      <span className="italic text-slate-500 flex items-center gap-1.5 text-xs font-normal">
                        <i className="fa-solid fa-circle-notch fa-spin text-brand-500"></i> Đang xử lý qua AI...
                      </span>
                    )}
                  </p>
                )}

                {/* Glossary matches */}
                {msg.glossaryMatches?.length > 0 && !swapped && !editing && !msg.failed && (
                  <div className="mt-2.5 pt-2 border-t border-brand-100/60 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-brand-600 font-semibold">Thuật ngữ:</span>
                    {msg.glossaryMatches.map((t, i) => (
                      <span
                        key={i}
                        className="text-[10px] px-1.5 bg-white text-brand-700 border border-brand-200 rounded font-medium"
                      >
                        ✓ {t}
                      </span>
                    ))}
                  </div>
                )}

                {/* Inline Feedback Form (POST /feedbacks) */}
                {showFeedback && (
                  <div className="mt-3 bg-white border border-brand-200 rounded-lg p-2.5 space-y-2 text-xs">
                    <div className="font-semibold text-brand-700">Gửi phản hồi bản dịch cho Admin duyệt</div>
                    <select
                      value={fbType}
                      onChange={(e) => setFbType(e.target.value)}
                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                    >
                      <option value="TERM_ERROR">Lỗi thuật ngữ (TERM_ERROR)</option>
                      <option value="WRONG_TRANSLATION">Dịch sai nghĩa (WRONG_TRANSLATION)</option>
                      <option value="SUGGESTION">Đề xuất cải thiện (SUGGESTION)</option>
                    </select>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={fbComment}
                      onChange={(e) => setFbComment(e.target.value)}
                      placeholder="Mô tả lỗi hoặc góp ý (1..1000 ký tự)..."
                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                    />
                    <input
                      maxLength={1000}
                      value={fbSuggested}
                      onChange={(e) => setFbSuggested(e.target.value)}
                      placeholder="Từ/câu đề xuất thay thế (tùy chọn)"
                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowFeedback(false)}
                        className="px-2 py-1 text-slate-500 hover:bg-slate-100 rounded"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={!fbComment.trim() || [...fbComment.trim()].length > 1000}
                        onClick={() => {
                          onFeedback?.(msg.id, {
                            feedback_type: fbType,
                            comment: fbComment.trim(),
                            suggested_text: fbSuggested.trim() || undefined,
                          });
                          setFbComment('');
                          setFbSuggested('');
                          setShowFeedback(false);
                        }}
                        className="px-3 py-1 bg-brand-600 disabled:opacity-50 text-white rounded font-semibold"
                      >
                        Gửi phản hồi
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Clarification Chip + custom input (hiển thị cho cả người gửi lẫn người nhận) */}
            {msg.clarify && (
              <div className="px-3.5 py-2.5 bg-amber-50/90 border-t border-amber-200/80 space-y-2">
                <p className="text-xs text-amber-900 font-medium">
                  <i className="fa-solid fa-circle-question mr-1.5 text-amber-600"></i>
                  {formatClarifyTitle(msg.clarify.q || msg.clarify.question)}
                </p>
                {Array.isArray(msg.clarify.options) && msg.clarify.options.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap">
                    {msg.clarify.options.map((o) => (
                      <button
                        key={o}
                        type="button"
                        onClick={() => onClarify(msg.id, o)}
                        className="text-xs bg-white border border-amber-300 text-amber-900 px-2.5 py-1 rounded-full hover:bg-amber-100 transition"
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex gap-1.5">
                  <input
                    value={clarifyInput}
                    maxLength={1000}
                    onChange={(e) => setClarifyInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && submitCustomClarify()}
                    placeholder="Hoặc nhập câu trả lời làm rõ..."
                    className="flex-1 text-xs bg-white border border-amber-300 rounded px-2 py-1 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    disabled={!clarifyInput.trim()}
                    onClick={submitCustomClarify}
                    className="text-xs bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-2.5 py-1 rounded font-semibold"
                  >
                    Xác nhận
                  </button>
                </div>
              </div>
            )}

            {/* Footer actions */}
            {(tText || showTranslatedBlock) && (
              <div className="px-3 py-1.5 bg-slate-100/80 border-t border-slate-200/70 flex items-center justify-between gap-2 flex-wrap text-xs">
                <button
                  type="button"
                  onClick={() => setSwapped(!swapped)}
                  disabled={!tText}
                  aria-pressed={swapped}
                  aria-label="Toggle Gốc ↔ Dịch"
                  className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-brand-600 px-2 py-1 rounded hover:bg-white disabled:opacity-40"
                  title={ui.toggleOrigTrans}
                >
                  <i className="fa-solid fa-arrows-up-down"></i> {ui.toggleOrigTrans}
                </button>

                {tText && onRate && (
                  <div className="flex items-center gap-0.5" title={ui.rateTooltip}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => onRate(msg.id, s)}
                        aria-label={`Đánh giá ${s} sao`}
                        className={`text-xs px-0.5 transition ${
                          (msg.userRating || 0) >= s ? 'text-amber-400' : 'text-slate-300 hover:text-amber-400'
                        }`}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1">
                  {tText && onFeedback && (
                    <button
                      type="button"
                      onClick={() => setShowFeedback(!showFeedback)}
                      className="flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:text-amber-900 px-2 py-1 rounded hover:bg-white"
                      title={ui.feedbackTitle}
                    >
                      <i className="fa-regular fa-flag"></i> {ui.feedbackBtn}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={startEdit}
                    disabled={!tText}
                    className="flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-800 px-2 py-1 rounded hover:bg-white disabled:opacity-40"
                  >
                    <i className="fa-solid fa-pen"></i> {ui.editBtn}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {isMe && (
        <button onClick={() => ctx.openProfile('me')} className="mt-1 shrink-0" title="Hồ sơ của bạn">
          <Avatar src={ctx.me.avatar} name={ctx.me.name} />
        </button>
      )}
    </div>
  );
}
