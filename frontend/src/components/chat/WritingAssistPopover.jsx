import { useState, useEffect, useRef } from 'react';
import { api } from '../../services/api';

const TARGET_LANGS = [
  { code: 'en', label: 'Tiếng Anh (EN)' },
  { code: 'vi', label: 'Tiếng Việt (VI)' },
  { code: 'ja', label: 'Tiếng Nhật (JA)' },
];

const TONES = [
  { code: 'fix_only', label: 'Chỉ sửa lỗi' },
  { code: 'professional', label: 'Chuyên nghiệp' },
  { code: 'friendly', label: 'Thân thiện' },
  { code: 'concise', label: 'Ngắn gọn' },
];

const EDIT_TYPE_LABELS = {
  grammar: { text: 'Ngữ pháp', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  wording: { text: 'Diễn đạt', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  glossary: { text: 'Glossary', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  tone: { text: 'Giọng điệu', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

/**
 * Phát hiện dấu hiệu mật khẩu chưa rõ ranh giới ở phía client trước khi gửi ra ngoài (FR-006, SC-003).
 * Khớp logic detect_uncertain_password_spans bên Python AI Service.
 */
export function detectUncertainPasswordSpans(text) {
  if (!text || typeof text !== 'string') return [];
  const spans = [];
  const pattern =
    /\b(?:mật khẩu|mat khau|password|passwd|pass|mk|pw)\b(?:\s+(?:mới|moi|của|cua|mình|minh|tôi|toi|is|là|la|nhé|nhe))*\s*(?:là|la|is|:|=)?\s*([^\s,;.!?]{4,40})/gi;

  let match;
  while ((match = pattern.exec(text)) !== null) {
    const candidate = (match[1] || '').trim();
    if (!candidate) continue;
    // Bỏ qua các từ nối tiếng Việt/Anh thông thường
    if (/^(là|la|is|của|cua|mới|moi|nhé|nhe|nha|vậy|vay|gì|gi|what|the|my)$/i.test(candidate)) {
      continue;
    }
    const start = match.index + match[0].lastIndexOf(candidate);
    spans.push({
      value: candidate,
      start,
      end: start + candidate.length,
    });
  }
  return spans;
}

function restoreLocalMasks(text, maskMap) {
  if (!text || !maskMap || maskMap.size === 0) return text;
  let restored = text;
  for (const [token, original] of maskMap.entries()) {
    restored = restored.split(token).join(original);
  }
  return restored;
}

/**
 * Giữ lại toàn bộ tag người dùng (@mention) từ câu nháp gốc nếu AI lỡ lược bỏ khi chuốt câu.
 */
export function preserveUserMentions(originalDraft, polishedText) {
  if (!originalDraft || !polishedText) return polishedText;
  const mentions = [];
  // Bắt tag có dấu cách ở đầu câu (vd: "@Vũ japan ") hoặc tag liền (@John, @tanaka_ken)
  const inlineMatches = originalDraft.match(/@[\p{L}\p{N}_.-]+/gu) || [];
  for (const m of inlineMatches) {
    if (!mentions.includes(m)) mentions.push(m);
  }
  if (mentions.length === 0) return polishedText;

  const missing = mentions.filter((m) => !polishedText.toLowerCase().includes(m.toLowerCase()));
  if (missing.length === 0) return polishedText;
  return `${missing.join(' ')} ${polishedText}`.trim();
}

export default function WritingAssistPopover({
  isOpen,
  draftText = '',
  nativeLang = 'vi',
  conversationId,
  onApply,
  onClose,
  onLoadingChange,
}) {
  const [targetLang, setTargetLang] = useState('');
  const [tone, setTone] = useState('fix_only');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [validationHint, setValidationHint] = useState('');
  const [piiPrompt, setPiiPrompt] = useState(null); // { spans: [...], maskValue: string }
  const [draftChangedWarning, setDraftChangedWarning] = useState(false);

  const submittedDraftRef = useRef(null);
  const requestSeqRef = useRef(0);
  const dialogRef = useRef(null);

  useEffect(() => {
    if (onLoadingChange) onLoadingChange(loading);
  }, [loading, onLoadingChange]);

  // Nếu người dùng sửa câu nháp trong lúc đang chờ hoặc sau khi đã có kết quả
  useEffect(() => {
    if (submittedDraftRef.current !== null && draftText !== submittedDraftRef.current) {
      if (loading || result) {
        setDraftChangedWarning(true);
      }
    }
  }, [draftText, loading, result]);

  // Reset trạng thái tạm khi đóng popover
  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setValidationHint('');
      setPiiPrompt(null);
      setDraftChangedWarning(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose?.();
    }
  };

  const executeRequest = async (overrideTone, confirmedMaskValues = null) => {
    const trimmed = draftText.trim();
    if (!trimmed) {
      setValidationHint('Vui lòng nhập câu nháp (1–5.000 ký tự) trước khi chuốt câu.');
      return;
    }
    if (trimmed.length > 5000) {
      setValidationHint('Câu nháp vượt quá giới hạn 5.000 ký tự.');
      return;
    }
    if (!targetLang || !['en', 'vi', 'ja'].includes(targetLang)) {
      setValidationHint('Vui lòng chọn ngôn ngữ đích (Tiếng Anh, Tiếng Việt hoặc Tiếng Nhật) trước khi gửi.');
      return;
    }

    // Kiểm tra vùng nghi ngờ mật khẩu trước khi gửi nếu người dùng chưa xác nhận
    if (confirmedMaskValues === null) {
      const uncertainSpans = detectUncertainPasswordSpans(trimmed);
      if (uncertainSpans.length > 0) {
        setPiiPrompt({
          spans: uncertainSpans,
          maskValue: uncertainSpans.map((s) => s.value).join(', '),
          pendingTone: overrideTone || tone,
        });
        setValidationHint('');
        setError(null);
        return;
      }
    }

    setValidationHint('');
    setError(null);
    setPiiPrompt(null);
    setDraftChangedWarning(false);

    // Nếu người dùng đã xác nhận vùng mật khẩu cần che, che cục bộ trước khi gửi API
    const maskMap = new Map();
    let payloadText = trimmed;
    if (Array.isArray(confirmedMaskValues) && confirmedMaskValues.length > 0) {
      confirmedMaskValues.forEach((rawVal, idx) => {
        const cleanVal = rawVal.trim();
        if (cleanVal && payloadText.includes(cleanVal)) {
          const token = `[REDACTED_SECRET_USER_${idx + 1}]`;
          maskMap.set(token, cleanVal);
          payloadText = payloadText.split(cleanVal).join(token);
        }
      });
    }

    const activeTone = overrideTone || tone;
    const reqId = ++requestSeqRef.current;
    submittedDraftRef.current = draftText;
    setLoading(true);

    try {
      const data = await api.writingAssist({
        text: payloadText,
        target_lang: targetLang,
        tone: activeTone,
        conversation_id: conversationId || undefined,
        native_lang: (nativeLang || 'vi').toLowerCase(),
      });

      // Nếu đã có request mới hơn thì bỏ qua kết quả cũ
      if (reqId !== requestSeqRef.current) return;

      // Khôi phục vùng mật khẩu đã che cục bộ (nếu có) và giữ nguyên @mention từ câu nháp gốc
      const restoredResult = {
        ...data,
        corrected_text: preserveUserMentions(trimmed, restoreLocalMasks(data.corrected_text, maskMap)),
        back_translation: data.back_translation
          ? restoreLocalMasks(data.back_translation, maskMap)
          : null,
        variants: data.variants
          ? Object.fromEntries(
              Object.entries(data.variants).map(([k, v]) => [
                k,
                preserveUserMentions(trimmed, restoreLocalMasks(v, maskMap)),
              ]),
            )
          : {},
      };

      setResult(restoredResult);
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      let friendlyMsg = err?.message || 'Không thể kết nối trợ lý soạn thảo AI. Câu nháp của bạn vẫn được giữ nguyên.';
      if (err?.status === 402 || err?.code === 'BUDGET_EXHAUSTED') {
        friendlyMsg = err.message || 'Ngân sách AI đã đạt giới hạn 50 USD. Không thể gọi thêm lượt AI trả phí.';
      } else if (err?.status === 429) {
        friendlyMsg = err.message || 'Bạn thao tác quá nhanh (tối đa 15 lượt/phút). Vui lòng chờ giây lát rồi thử lại.';
      } else if (err?.status === 503 || err?.code === 'AI_UNAVAILABLE') {
        friendlyMsg =
          err.message || 'Dịch vụ trợ lý soạn thảo AI tạm thời không khả dụng. Câu nháp của bạn vẫn được giữ nguyên.';
      }
      setError({ message: friendlyMsg, status: err?.status, code: err?.code });
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleConfirmPiiAndSend = () => {
    if (!piiPrompt) return;
    const values = piiPrompt.maskValue
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    executeRequest(piiPrompt.pendingTone, values);
  };

  const handleCancelPii = () => {
    setPiiPrompt(null);
  };

  const handleApplyText = (chosenText) => {
    if (!chosenText) return;
    onApply?.(chosenText);
    onClose?.();
  };

  const variantEntries = result?.variants ? Object.entries(result.variants) : [];

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="false"
      aria-label="Trợ lý soạn thảo AI"
      onKeyDown={handleKeyDown}
      tabIndex={-1}
      className="absolute bottom-full left-4 right-4 md:left-auto md:right-4 md:w-[520px] mb-2 z-30 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 text-slate-800 max-h-[75vh] overflow-y-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <span className="text-base" aria-hidden="true">✨</span>
          <h3 className="text-sm font-bold text-slate-900">Trợ lý soạn thảo AI</h3>
          {result?.source === 'fallback' && (
            <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded-full bg-amber-100 text-amber-800 border border-amber-300">
              FALLBACK
            </span>
          )}
          {result?.source === 'llm' && (
            <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              AI • {result.latency_ms}ms
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng trợ lý soạn thảo"
          className="text-slate-400 hover:text-slate-700 px-1.5 py-0.5 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-500"
        >
          ✕
        </button>
      </div>

      {/* Controls: Target Language (FR-012) & 4 Tones (FR-004) */}
      <div className="mt-3 space-y-2.5">
        <div>
          <div className="text-[11px] font-semibold text-slate-500 mb-1">Ngôn ngữ đích *</div>
          <div className="flex flex-wrap gap-1.5">
            {TARGET_LANGS.map((lang) => (
              <button
                key={lang.code}
                type="button"
                aria-pressed={targetLang === lang.code}
                onClick={() => {
                  setTargetLang(lang.code);
                  setValidationHint('');
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                  targetLang === lang.code
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {lang.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500 mb-1">Giọng điệu (Tone)</div>
          <div className="flex flex-wrap gap-1.5">
            {TONES.map((t) => (
              <button
                key={t.code}
                type="button"
                aria-pressed={tone === t.code}
                onClick={() => setTone(t.code)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                  tone === t.code
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-400 font-semibold'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-slate-400">
            Phím tắt: <kbd className="px-1 py-0.5 bg-slate-100 rounded border border-slate-200">Ctrl+Shift+G</kbd> · <kbd className="px-1 py-0.5 bg-slate-100 rounded border border-slate-200">Esc</kbd> đóng
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => executeRequest(tone, null)}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 text-white hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed transition focus:outline-none focus:ring-2 focus:ring-brand-500"
          >
            {loading ? 'Đang phân tích...' : 'Phân tích'}
          </button>
        </div>
      </div>

      {/* Live status / validation / warning / error region */}
      <div aria-live="polite" className="mt-3 space-y-2">
        {validationHint && (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {validationHint}
          </div>
        )}

        {draftChangedWarning && (
          <div className="text-xs text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>⚠️ Câu nháp đã thay đổi — kết quả cũ không tự động ghi đè.</span>
            <button
              type="button"
              onClick={() => executeRequest(tone, null)}
              className="shrink-0 font-semibold text-brand-700 hover:underline"
            >
              Phân tích lại
            </button>
          </div>
        )}

        {loading && (
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse"></span>
            Đang kiểm tra ngữ pháp, thuật ngữ Glossary và ngữ cảnh hội thoại...
          </div>
        )}

        {/* Uncertain password PII confirmation dialog (FR-006, SC-003) */}
        {piiPrompt && (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-2">
            <div className="text-xs font-bold text-rose-800">
              🔒 Phát hiện dấu hiệu mật khẩu chưa rõ ranh giới
            </div>
            <p className="text-xs text-rose-700">
              Vui lòng xem lại và xác nhận chuỗi cần che trước khi gửi tới AI bên ngoài (nếu không xác nhận, hệ thống sẽ không gửi dữ liệu đi):
            </p>
            <input
              type="text"
              aria-label="Chuỗi mật khẩu cần che"
              value={piiPrompt.maskValue}
              onChange={(e) => setPiiPrompt({ ...piiPrompt, maskValue: e.target.value })}
              className="w-full text-xs bg-white border border-rose-300 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-400"
            />
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCancelPii}
                className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white text-slate-700 border border-slate-300 hover:bg-slate-50"
              >
                Hủy, không gửi
              </button>
              <button
                type="button"
                onClick={handleConfirmPiiAndSend}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
              >
                Che và tiếp tục gửi
              </button>
            </div>
          </div>
        )}

        {/* Error state with Retry (draft preserved 100%) */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 flex items-start justify-between gap-3">
            <div className="text-xs text-red-700">{error.message}</div>
            <button
              type="button"
              onClick={() => executeRequest(tone, null)}
              className="shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white text-red-700 border border-red-300 hover:bg-red-100"
            >
              Thử lại
            </button>
          </div>
        )}
      </div>

      {/* Result section */}
      {result && !loading && (
        <div className="mt-3 space-y-3">
          {/* Fallback banner with Retry with AI button */}
          {result.source === 'fallback' && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-900">
              <span>Đang dùng chế độ dự phòng không phí (MT + Glossary).</span>
              <button
                type="button"
                onClick={() => executeRequest(tone, null)}
                className="shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700"
              >
                Thử lại với AI
              </button>
            </div>
          )}

          {/* Main corrected text */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Câu gợi ý chính
              </span>
              <button
                type="button"
                onClick={() => handleApplyText(result.corrected_text)}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                Áp dụng
              </button>
            </div>
            <p className="text-sm font-medium text-slate-900 leading-relaxed">
              {result.corrected_text}
            </p>
            {result.is_already_natural && (!result.edits || result.edits.length === 0) && (
              <p className="text-xs text-emerald-700">
                ✓ Câu của bạn đã tự nhiên, không phát hiện lỗi ngữ pháp.
              </p>
            )}
            {result.back_translation && (
              <div className="pt-2 border-t border-slate-200 text-xs text-slate-600">
                <span className="font-semibold text-slate-500">Dịch ngược kiểm chứng: </span>
                <span>{result.back_translation}</span>
              </div>
            )}
          </div>

          {/* Edits list with Vietnamese explanations */}
          {Array.isArray(result.edits) && result.edits.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Giải thích các chỗ sửa ({result.edits.length})
              </div>
              <ul className="space-y-1.5">
                {result.edits.map((ed, idx) => {
                  const badge = EDIT_TYPE_LABELS[ed.type] || EDIT_TYPE_LABELS.wording;
                  return (
                    <li
                      key={idx}
                      className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-2 space-y-1"
                    >
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className={`px-1.5 py-0.5 text-[10px] font-semibold rounded border ${badge.cls}`}>
                          {badge.text}
                        </span>
                        <span className="line-through text-rose-600">{ed.from}</span>
                        <span className="text-slate-400">→</span>
                        <span className="font-semibold text-emerald-700">{ed.to}</span>
                      </div>
                      <div className="text-slate-600">{ed.reason}</div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Alternative variants (minimum 2) */}
          {variantEntries.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Phương án diễn đạt thay thế
              </div>
              <div className="space-y-1.5">
                {variantEntries.map(([key, val], idx) => (
                  <div
                    key={key}
                    className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-start justify-between gap-2"
                  >
                    <div className="text-xs text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-500 mr-1.5">#{idx + 1}</span>
                      {val}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApplyText(val)}
                      className="shrink-0 px-2 py-1 rounded-md text-[11px] font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-200"
                    >
                      Dùng câu này
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
