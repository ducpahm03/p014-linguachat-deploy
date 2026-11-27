import { useState, useContext } from 'react';
import { AppCtx } from '../../contexts/AppContext';
import { THREADS } from '../../data/mockData';
import { Avatar, Tag } from '../ui/Common';

function GifBubble({ msg, isMe }) {
  const ctx = useContext(AppCtx);
  const g = msg.gif;
  return (
    <div className={`flex gap-3 mb-6 ${isMe ? 'justify-end' : 'justify-start'}`}>
      {!isMe && <button onClick={() => ctx.openProfile(msg.sender.id)} className="mt-1 shrink-0" title="Xem hồ sơ"><Avatar src={msg.sender.avatar} name={msg.sender.name} /></button>}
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
      {isMe && <button onClick={() => ctx.openProfile('me')} className="mt-1 shrink-0"><Avatar src={ctx.me.avatar} name={ctx.me.name} /></button>}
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
  const [showFeedback, setShowFeedback] = useState(false);
  const [fbType, setFbType] = useState('TERM_ERROR');
  const [fbComment, setFbComment] = useState('');
  const [fbSuggested, setFbSuggested] = useState('');

  const tr = msg.translations;
  const tLang = tr ? (isMe ? Object.keys(tr)[0] : 'VI') : (msg.lang || 'EN');
  const tText = tr ? (isMe ? Object.values(tr)[0] : tr.VI) : '';
  const top = swapped ? [tText, tLang, 'BẢN DỊCH'] : [msg.originalText, msg.originalLang, 'NGUYÊN BẢN'];
  const bot = swapped ? [msg.originalText, msg.originalLang, 'NGUYÊN BẢN'] : [tText, tLang, msg.edited ? 'ĐÃ HIỆU ĐÍNH' : 'DỊCH TỰ ĐỘNG'];
  const copy = () => navigator.clipboard?.writeText(tText || msg.originalText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  const startEdit = () => { setDraft(tText); setEditing(true); };
  const save = () => { onEdit(msg.id, tLang, draft); setEditing(false); };
  const showTop = mode !== 'trans';
  const showBot = mode !== 'orig';
  const langName = { JA: 'NHẬT', DE: 'ĐỨC', EN: 'ANH' }[msg.originalLang];

  if (msg.gif) return <GifBubble msg={msg} isMe={isMe} />;

  return (
    <div className={`flex gap-3 mb-6 group relative ${isMe ? 'justify-end' : 'justify-start'}`}>
      {!isMe && <button onClick={() => ctx.openProfile(msg.sender.id)} className="mt-1 shrink-0" title="Xem hồ sơ"><Avatar src={msg.sender.avatar} name={msg.sender.name} /></button>}
      <div className={`max-w-[88%] md:max-w-[75%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
        {pinned && (
          <div className="text-[11px] text-brand-600 font-bold mb-1 flex items-center gap-1 bg-brand-50 px-2 py-0.5 rounded-full border border-brand-200">
            <i className="fa-solid fa-thumbtack"></i> Đã ghim
          </div>
        )}
        <div className="flex items-center gap-2 mb-1.5 px-1 flex-wrap">
          <button onClick={() => ctx.openProfile(isMe ? 'me' : msg.sender.id)} className="text-sm font-bold text-slate-700 hover:text-brand-600 hover:underline">
            {isMe ? ctx.me.name : msg.sender.name}
          </button>
          <span className="text-xs text-slate-400">{msg.time}</span>
          <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-mono uppercase">
            {isMe ? 'TIẾNG VIỆT' : `TỪ TIẾNG ${langName}`}
          </span>
          <Tag id={msg.thread} />
        </div>

        <div className="relative w-full">
          {/* Hover action buttons */}
          <div className={`absolute -top-4 ${isMe ? 'left-0 -translate-x-4' : 'right-0 translate-x-4'} opacity-0 group-hover:opacity-100 transition-opacity bg-white border border-slate-200 shadow-md rounded-lg flex items-center p-1 gap-1 z-10`}>
            <button onClick={() => onReply(msg)} className="w-8 h-8 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded" title="Trả lời"><i className="fa-solid fa-reply"></i></button>
            <button onClick={copy} className="w-8 h-8 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded" title="Sao chép">
              {copied ? <i className="fa-solid fa-check text-emerald-500"></i> : <i className="fa-regular fa-copy"></i>}
            </button>
            <button onClick={() => setPinned(!pinned)} className={`w-8 h-8 rounded ${pinned ? 'text-brand-600 bg-brand-50' : 'text-slate-400 hover:text-brand-600 hover:bg-brand-50'}`} title="Ghim">
              <i className="fa-solid fa-thumbtack"></i>
            </button>
          </div>

          <div className={`rounded-2xl border shadow-sm overflow-hidden bg-white ${isMe ? 'border-brand-200 rounded-tr-none' : 'border-slate-200 rounded-tl-none'}`}>
            {/* Reply reference */}
            {msg.replyTo && (
              <div className="mx-3 mt-3 mb-1 p-2 bg-slate-100 border-l-4 border-brand-400 rounded-r text-xs">
                <div className="font-bold text-brand-700">{msg.replyTo.senderName}</div>
                <div className="text-slate-600 truncate">{msg.replyTo.text}</div>
              </div>
            )}

            {/* Original text section */}
            {showTop && (
              <div className={`p-3.5 bg-slate-50/70 ${showBot ? 'border-b border-slate-200/80' : ''}`}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 font-mono">{top[2]} • {top[1]}</span>
                  <i className="fa-solid fa-volume-high text-slate-400 cursor-pointer hover:text-brand-600 text-xs" title="Nghe"></i>
                </div>
                {msg.voice && !swapped && (
                  <div className="flex items-center gap-2 mb-2 bg-white border border-slate-200 rounded-full px-2 py-1">
                    <button className="w-7 h-7 rounded-full bg-brand-600 text-white text-xs flex items-center justify-center">
                      <i className="fa-solid fa-play"></i>
                    </button>
                    <div className="flex items-center gap-[2px] flex-1 h-6">
                      {[6, 12, 8, 16, 10, 18, 7, 14, 9, 12, 6, 15, 8, 11, 5, 13].map((h, i) => (
                        <span key={i} className="w-[3px] bg-brand-400/70 rounded" style={{ height: h }}></span>
                      ))}
                    </div>
                    <span className="text-[11px] text-slate-500 font-mono pr-1">{msg.voice}</span>
                  </div>
                )}
                <p className="text-sm text-slate-800 leading-relaxed">
                  {msg.voice && !swapped && <span className="text-[10px] text-slate-400 mr-1">Phiên âm:</span>}
                  {top[0]}
                </p>
              </div>
            )}

            {/* Translation section */}
            {showBot && (
              <div className="p-3.5 bg-brand-50/40">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-brand-100 text-brand-700 font-mono">
                      <i className="fa-solid fa-star text-amber-500 mr-1"></i>{bot[2]} • {bot[1]}
                    </span>
                    {msg.cacheHit && (
                      <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-mono">
                        <i className="fa-solid fa-bolt"></i> Cache Hit
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">{msg.latency}</span>
                </div>

                {msg.failed ? (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-xs text-red-700 flex items-center justify-between gap-2">
                    <span><i className="fa-solid fa-triangle-exclamation mr-1.5"></i>Dịch thất bại (GPT-4o hết thời gian). Tin nhắn gốc vẫn được gửi.</span>
                    <button onClick={() => onRetry(msg.id)} className="shrink-0 font-semibold bg-white border border-red-200 px-2 py-1 rounded hover:bg-red-100">Dịch lại (NLLB)</button>
                  </div>
                ) : msg.aiOff && !tr ? (
                  <div className="bg-slate-100 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-600 flex items-center justify-between gap-2">
                    <span><i className="fa-solid fa-power-off mr-1.5"></i>Tin này chưa được dịch vì AI đang tắt.</span>
                    <button onClick={() => onRetry(msg.id)} className="shrink-0 font-semibold text-brand-700 bg-white border border-slate-200 px-2 py-1 rounded hover:bg-brand-50">Dịch tin này</button>
                  </div>
                ) : editing ? (
                  <div className="space-y-2">
                    <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={3} className="w-full text-sm border border-brand-300 rounded-lg p-2 focus:outline-none focus:ring-1 focus:ring-brand-500" autoFocus />
                    <div className="flex justify-end gap-2 text-xs">
                      <button onClick={() => setEditing(false)} className="px-2 py-1 text-slate-500 hover:bg-white rounded">Hủy</button>
                      <button onClick={save} className="px-3 py-1 bg-brand-600 text-white rounded font-semibold">Lưu & gửi phản hồi</button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm font-medium text-slate-900 leading-relaxed">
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
                      <span key={i} className="text-[10px] px-1.5 bg-white text-brand-700 border border-brand-200 rounded font-medium">✓ {t}</span>
                    ))}
                  </div>
                )}

                {/* Clarification */}
                {msg.clarify && (
                  <div className="mt-3 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    <p className="text-xs text-amber-800 font-medium mb-2">
                      <i className="fa-solid fa-circle-question mr-1.5"></i>{msg.clarify.q || msg.clarify.question}
                    </p>
                    <div className="flex gap-2 flex-wrap">
                      {msg.clarify.options.map(o => (
                        <button key={o} onClick={() => onClarify(msg.id, o)} className="text-xs bg-white border border-amber-300 text-amber-800 px-2.5 py-1 rounded-full hover:bg-amber-100">
                          {o}
                        </button>
                      ))}
                    </div>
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
                      value={fbComment}
                      onChange={(e) => setFbComment(e.target.value)}
                      placeholder="Mô tả lỗi hoặc góp ý (1..1000 ký tự)..."
                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                    />
                    <input
                      value={fbSuggested}
                      onChange={(e) => setFbSuggested(e.target.value)}
                      placeholder="Từ/câu đề xuất thay thế (tùy chọn)"
                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setShowFeedback(false)} className="px-2 py-1 text-slate-500 hover:bg-slate-100 rounded">
                        Hủy
                      </button>
                      <button
                        type="button"
                        disabled={!fbComment.trim()}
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

            {/* Footer actions */}
            <div className="px-3 py-1.5 bg-slate-100/80 border-t border-slate-200/70 flex items-center justify-between gap-2 flex-wrap text-xs">
              <button
                onClick={() => setSwapped(!swapped)}
                disabled={mode !== 'both'}
                className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-brand-600 px-2 py-1 rounded hover:bg-white disabled:opacity-40"
                title="Hoán đổi Gốc và Dịch"
              >
                <i className="fa-solid fa-arrows-up-down"></i> Toggle Gốc ↔ Dịch
              </button>

              {tText && onRate && (
                <div className="flex items-center gap-0.5" title="Đánh giá bản dịch (1–5 sao)">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onRate(msg.id, s)}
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
                    title="Gửi góp ý thuật ngữ cho Admin"
                  >
                    <i className="fa-regular fa-flag"></i> Góp ý
                  </button>
                )}
                <button
                  onClick={startEdit}
                  disabled={!tText}
                  className="flex items-center gap-1 text-[11px] font-semibold text-brand-600 hover:text-brand-800 px-2 py-1 rounded hover:bg-white disabled:opacity-40"
                >
                  <i className="fa-solid fa-pen"></i> Hiệu đính
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      {isMe && <button onClick={() => ctx.openProfile('me')} className="mt-1 shrink-0" title="Hồ sơ của bạn"><Avatar src={ctx.me.avatar} name={ctx.me.name} /></button>}
    </div>
  );
}
