import { useState, useRef, useEffect, useContext } from 'react';
import { AppCtx } from '../../contexts/AppContext';
import { THREADS } from '../../data/mockData';
import ChatBubble from './ChatBubble';
import WritingAssistPopover from './WritingAssistPopover';
import EmojiPicker from '../ui/EmojiPicker';
import GifPicker from '../ui/GifPicker';
import { getUiStrings } from '../../lib/i18n';

const AMBIGUOUS_WORD_RE = /\b(bank|spring|charge|lead|bat|bark|match|date|right|left|light|watch|seal|crane|fair)\b/i;
const VAGUE_VI_RE = /\b(cái đó|chỗ đó|bên đó|việc đó|nó bị|gửi lại cái|xem lại giúp|như cũ)\b/i;
const VI_DIACRITIC_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const EN_WORD_RE = /\b(please|check|fix|issue|need|fast|yesterday|tomorrow|send|update|confirm|meeting|price|delivery|car|chassis|brake|status|urgent)\b/i;

/**
 * Kiểm tra nhẹ tại trình duyệt (0 tốn phí API) các câu có từ đa nghĩa, câu mơ hồ hoặc gõ trộn ngôn ngữ
 * và hiển thị gợi ý theo ngôn ngữ gốc người dùng đã chọn (vi / en / ja).
 */
export function detectPreSendDraftHint(rawText, userLang = 'vi') {
  const trimmed = (rawText || '').trim();
  if (trimmed.length < 6) return null;

  const ui = getUiStrings(userLang);

  if (VI_DIACRITIC_RE.test(trimmed) && EN_WORD_RE.test(trimmed)) {
    return ui.hintMixed;
  }
  const ambMatch = trimmed.match(AMBIGUOUS_WORD_RE);
  if (ambMatch) {
    return ui.hintAmbiguous(ambMatch[1]);
  }
  if (VAGUE_VI_RE.test(trimmed) && trimmed.length < 60) {
    return ui.hintVague;
  }
  return null;
}

export default function ChatArea({ room, messages, send, onEdit, onRetry, onClarify, onRate, onFeedback, mode, setMode, aiOn, toggleAI, sendGif, sendImages, theme = 'slate', onManageMembers }) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [thread, setThread] = useState('all');
  const [recording, setRecording] = useState(false);
  const [picker, setPicker] = useState(null);
  const [writingAssistOpen, setWritingAssistOpen] = useState(false);
  const [writingAssistLoading, setWritingAssistLoading] = useState(false);
  const [preSendHint, setPreSendHint] = useState(null);
  const [hintDismissedFor, setHintDismissedFor] = useState('');
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const ctx = useContext(AppCtx);

  const insertEmoji = em => {
    const el = inputRef.current;
    const a = el?.selectionStart ?? text.length;
    const b = el?.selectionEnd ?? a;
    setText(text.slice(0, a) + em + text.slice(b));
    setTimeout(() => { el?.focus(); el?.setSelectionRange(a + em.length, a + em.length); }, 0);
  };

  useEffect(() => { endRef.current?.scrollIntoView?.({ behavior: 'smooth' }); }, [messages.length, thread]);
  useEffect(() => {
    setReplyTo(null);
    setThread('all');
    setSearch('');
    setWritingAssistOpen(false);
    setPreSendHint(null);
  }, [room.id]);

  const userLang = (ctx?.me?.lang || 'vi').toLowerCase();
  const ui = getUiStrings(userLang);

  // Debounce 1s kiểm tra câu mơ hồ / đa nghĩa / gõ trộn ngay khi đang soạn (0 tốn phí API)
  useEffect(() => {
    if (writingAssistOpen || !text.trim() || text === hintDismissedFor) {
      setPreSendHint(null);
      return;
    }
    const timer = setTimeout(() => {
      setPreSendHint(detectPreSendDraftHint(text, userLang));
    }, 1000);
    return () => clearTimeout(timer);
  }, [text, writingAssistOpen, hintDismissedFor, userLang]);

  const closeWritingAssist = () => {
    setWritingAssistOpen(false);
    inputRef.current?.focus();
  };

  const applyWritingAssist = (newText) => {
    setText(newText);
    setWritingAssistOpen(false);
    inputRef.current?.focus();
  };

  const present = [...new Set(messages.map(m => m.thread).filter(Boolean))];
  const shown = messages.filter(m =>
    (thread === 'all' || m.thread === thread) &&
    (!search || (m.originalText + (Object.values(m.translations || {}).join(' '))).toLowerCase().includes(search.toLowerCase()))
  );

  const go = () => {
    if (!text.trim()) return;
    send(room, text, replyTo, thread === 'all' ? null : thread);
    setText('');
    setReplyTo(null);
  };

  const themeClasses = {
    slate: 'bg-slate-50',
    blue: 'bg-gradient-to-b from-blue-50/70 to-indigo-50/50',
    emerald: 'bg-gradient-to-b from-emerald-50/60 to-teal-50/40',
    warm: 'bg-gradient-to-b from-amber-50/60 to-orange-50/30',
    dark: 'bg-slate-900',
  };

  return (
    <main
      className="flex-1 flex flex-col h-full relative min-w-0 transition-colors duration-300"
      style={{ backgroundColor: 'var(--bg-chat-body)' }}
    >
      {/* Header */}
      <header
        className="px-6 flex-shrink-0 relative transition-colors duration-300"
        style={{ backgroundColor: 'var(--bg-chat-header)', borderBottom: '1px solid var(--border-main)' }}
      >
        <div className="h-16 flex items-center justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <i className={`fa-solid ${room.type === 'group' ? 'fa-users' : 'fa-user'} text-slate-400`}></i>
              <h2
                onClick={() => room.type === 'direct' && ctx.openProfile(room.id.replace('user-', ''))}
                className={`text-lg font-bold truncate ${room.type === 'direct' ? 'cursor-pointer hover:text-brand-600' : ''}`}
                style={{ color: 'var(--text-primary)' }}
                title={room.type === 'direct' ? 'Xem hồ sơ' : ''}
              >
                {room.name}
              </h2>
              <span className="text-sm">{room.flags}</span>
            </div>
            <div className="text-xs mt-1 flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
              {room.type === 'group' ? (
                <button
                  type="button"
                  onClick={() => onManageMembers && onManageMembers(room)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200/80 hover:border-blue-200 font-medium transition"
                  title={ui.membersTooltip}
                >
                  <i className="fa-solid fa-user-group text-[10px]"></i>
                  <span>{ui.membersCount(room.memberList?.length ?? room.members ?? 0)}</span>
                </button>
              ) : (
                <span>{ui.directChat}</span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div
              className="hidden md:flex rounded-lg p-0.5 text-[11px] font-semibold border transition-colors"
              style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-main)' }}
              title={ui.modeTooltip}
            >
              {[['orig', ui.modeOrig], ['both', ui.modeBoth], ['trans', ui.modeTrans]].map(([k, l]) => (
                <button
                  key={k}
                  onClick={() => setMode(k)}
                  className="px-2.5 py-1 rounded-md transition"
                  style={
                    mode === k
                      ? { backgroundColor: 'var(--bg-card)', color: 'var(--text-secondary)', boxShadow: '0 1px 2px rgba(0,0,0,0.1)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {l}
                </button>
              ))}
            </div>
            <button
              onClick={toggleAI}
              role="switch"
              aria-checked={aiOn}
              title={aiOn ? ui.aiOnTooltip : ui.aiOffTooltip}
              className={`px-3 py-1 border rounded-full text-xs font-semibold items-center gap-1.5 hidden md:flex transition ${aiOn ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' : 'bg-slate-100 text-slate-500 border-slate-300 hover:bg-slate-200'}`}
            >
              <span className={`w-2 h-2 rounded-full ${aiOn ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`}></span>
              {aiOn ? ui.aiOn : ui.aiOff}
            </button>
            <div className="flex items-center gap-2 border-l pl-3" style={{ borderColor: 'var(--border-main)' }}>
              <button
                type="button"
                onClick={() => setSearching(!searching)}
                title={ui.searchTooltip}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition ${
                  searching
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-400 hover:text-blue-600 hover:bg-slate-100'
                }`}
              >
                <i className="fa-solid fa-magnifying-glass text-sm"></i>
              </button>
            </div>
          </div>
        </div>

        {/* Thread filter */}
        {present.length > 0 && (
          <div className="pb-2.5 flex items-center gap-1.5 overflow-x-auto text-xs">
            <span className="text-slate-400 mr-1 shrink-0">
              <i className="fa-solid fa-diagram-project mr-1"></i>Luồng:
            </span>
            {['all', ...present].map(t => (
              <button
                key={t}
                onClick={() => setThread(t)}
                className={`shrink-0 px-2.5 py-1 rounded-full border font-semibold transition ${thread === t ? 'bg-brand-600 text-white border-brand-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
              >
                {t === 'all' ? 'Tất cả' : THREADS[t]?.label || t}
              </button>
            ))}
          </div>
        )}

        {/* Search bar */}
        {searching && (
          <div className="absolute top-16 right-0 w-72 bg-white border border-slate-200 shadow-lg p-2 rounded-bl-xl z-20 flex gap-2">
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={ui.searchPlaceholder}
              className="flex-1 bg-slate-50 border border-slate-200 rounded p-1.5 text-sm focus:outline-none focus:border-brand-500"
              autoFocus
            />
            <button onClick={() => { setSearching(false); setSearch(''); }} className="text-slate-400 hover:text-slate-700 px-2">
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        )}
      </header>

      {/* Messages area */}
      <div
        className="flex-1 overflow-y-auto p-6 transition-colors duration-300"
        style={{ backgroundColor: 'var(--bg-chat-body)' }}
      >
        {shown.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm gap-2">
            <i className="fa-regular fa-comments text-3xl"></i>
            {search ? ui.emptySearch : ui.emptyRoom}
          </div>
        )}
        {shown.map(m => (
          <ChatBubble key={m.id} msg={m} mode={mode} onReply={setReplyTo} onEdit={onEdit} onRetry={onRetry} onClarify={onClarify} onRate={onRate} onFeedback={onFeedback} />
        ))}
        <div ref={endRef} />
      </div>

      {/* Input area */}
      <div
        className="p-4 transition-colors duration-300 flex-shrink-0 relative"
        style={{ backgroundColor: 'var(--bg-chat-input)', borderTop: '1px solid var(--border-main)' }}
      >
        {picker && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setPicker(null)}></div>
            <div className="pop absolute bottom-full left-4 mb-2 z-30 w-80 bg-white border border-slate-200 rounded-xl shadow-xl p-3">
              {picker === 'emoji' ? <EmojiPicker onPick={insertEmoji} /> : <GifPicker onPick={g => { sendGif(room, g); setPicker(null); }} />}
            </div>
          </>
        )}

        <WritingAssistPopover
          isOpen={writingAssistOpen}
          draftText={text}
          nativeLang={(ctx?.me?.lang || 'vi').toLowerCase()}
          conversationId={room?.id}
          onApply={applyWritingAssist}
          onClose={closeWritingAssist}
          onLoadingChange={setWritingAssistLoading}
        />

        {!aiOn && (
          <div className="mb-2 mx-4 text-xs text-slate-600 bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
            <span><i className="fa-solid fa-power-off mr-1.5"></i>{ui.aiOffBanner}</span>
            <button onClick={toggleAI} className="font-semibold text-brand-600 hover:underline">{ui.turnBackOn}</button>
          </div>
        )}

        {preSendHint && !writingAssistOpen && (
          <div
            role="status"
            aria-live="polite"
            className="mb-2 mx-4 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <span aria-hidden="true">💡</span>
              <span className="truncate">{preSendHint}</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPreSendHint(null);
                  setWritingAssistOpen(true);
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] transition"
              >
                {ui.hintOpenBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setHintDismissedFor(text);
                  setPreSendHint(null);
                }}
                aria-label={ui.hintCloseLabel}
                className="text-amber-700 hover:text-amber-900 px-1"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {replyTo && (
          <div className="mb-2 bg-slate-50 border-l-4 border-brand-500 p-2 rounded-r-lg flex justify-between items-start mx-4">
            <div className="min-w-0">
              <div className="text-xs font-bold text-brand-700 mb-0.5">{ui.replyingTo(replyTo.sender.name)}</div>
              <div className="text-xs text-slate-600 truncate">{replyTo.originalText}</div>
            </div>
            <button onClick={() => setReplyTo(null)} className="text-slate-400 hover:text-red-500 px-2">
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        )}

        <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-full px-4 py-2 focus-within:border-brand-500 focus-within:ring-1 focus-within:ring-brand-500 transition shadow-sm">
          <input type="file" id="file-upload" className="hidden" multiple />
          <label htmlFor="file-upload" className="text-slate-400 hover:text-brand-600 text-lg cursor-pointer" title="Đính kèm tệp">
            <i className="fa-solid fa-circle-plus"></i>
          </label>
          <input
            type="file"
            id="image-upload"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            multiple
            onChange={e => {
              const files = [...(e.target.files || [])];
              e.target.value = '';
              if (files.length === 0 || !sendImages) return;
              sendImages(room, files, { replyTo });
              setReplyTo(null);
            }}
          />
          <label htmlFor="image-upload" className="text-slate-400 hover:text-brand-600 text-lg cursor-pointer" title={ui.imgAttach}>
            <i className="fa-regular fa-image"></i>
          </label>
          <button
            onClick={() => setPicker(picker === 'gif' ? null : 'gif')}
            className={`text-[11px] font-bold border-2 rounded px-1 h-5 flex items-center transition ${picker === 'gif' ? 'text-brand-600 border-brand-600' : 'text-slate-400 border-slate-400 hover:text-brand-600 hover:border-brand-600'}`}
            title="Chọn GIF"
          >
            GIF
          </button>
          <button
            onClick={() => setPicker(picker === 'emoji' ? null : 'emoji')}
            className={`text-lg transition ${picker === 'emoji' ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'}`}
            title="Biểu tượng cảm xúc"
          >
            <i className="fa-regular fa-face-smile"></i>
          </button>

          {recording ? (
            <div className="flex-1 flex items-center gap-2 text-sm text-red-500 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse"></span>
              Đang ghi âm... sẽ phiên âm và dịch khi gửi
            </div>
          ) : (
            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
                  e.preventDefault();
                  setPicker(null);
                  setWritingAssistOpen(true);
                  return;
                }
                if (e.key === 'Enter') go();
              }}
              placeholder={aiOn ? ui.inputPlaceholderOn : ui.inputPlaceholderOff}
              className="flex-1 bg-transparent focus:outline-none text-sm py-1.5 px-2 text-slate-800 placeholder-slate-400"
            />
          )}

          <button
            type="button"
            disabled={writingAssistLoading}
            onClick={() => {
              setPicker(null);
              setWritingAssistOpen(prev => !prev);
            }}
            aria-label={ui.polishTooltip}
            title={ui.polishTooltip}
            className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold border transition flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed ${
              writingAssistOpen
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
            }`}
          >
            <span aria-hidden="true">✨</span>
            <span>{ui.polishBtn}</span>
          </button>

          <button
            type="button"
            onClick={go}
            disabled={!text.trim()}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition ${
              text.trim()
                ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-sm'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
            title={ui.sendTooltip}
          >
            <i className="fa-solid fa-paper-plane text-xs"></i>
          </button>
        </div>
        <p className="text-[10px] text-slate-400 mt-1.5 text-center">{ui.footerHint}</p>
      </div>
    </main>
  );
}
