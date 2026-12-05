// T042 (007-image-translation, US1) — kết quả dịch ảnh: tab "Danh sách" + tab "Trên ảnh" (overlay).
import { useState } from 'react';
import { formatUi, getUiStrings } from '../../lib/i18n';

const SOURCE_LABEL_KEYS = {
  llm: 'imgSourceLlm',
  fallback: 'imgSourceFallback',
  free_mt: 'imgSourceFreeMt',
  cache: 'imgSourceCache',
  mock: 'imgSourceMock',
  none: 'imgSourceNone',
};

const pct = (v) => `${+(Number(v) * 100).toFixed(4)}%`;

// Văn bản hiển thị cho 1 đoạn: bản dịch, hoặc giữ nguyên chữ gốc khi không cần dịch / dịch lỗi.
export const blockDisplayText = (b) => (b.needs_translation && b.translated_text ? b.translated_text : b.original_text);

// T059 (US3): huy hiệu cảnh báo an toàn — nhãn theo ngôn ngữ giao diện, chi tiết từ AI trong tooltip.
function SafetyBadge({ warning, ui, compact = false }) {
  if (!warning) return null;
  return (
    <span
      data-testid="image-safety-badge"
      role="note"
      title={warning}
      aria-label={`${ui.imgSafetyWarning}: ${warning}`}
      className={`inline-flex items-center gap-1 font-bold rounded bg-amber-100 text-amber-800 ${
        compact ? 'text-[9px] px-1 py-px' : 'text-[10px] px-1.5 py-0.5'
      }`}
    >
      <i className="fa-solid fa-triangle-exclamation"></i>
      {ui.imgSafetyWarning}
    </span>
  );
}

function StatusNote({ result, ui }) {
  let text = null;
  if (result.status === 'NO_TEXT') text = ui.imgNoText;
  else if (result.status === 'ALREADY_TARGET_LANG') text = ui.imgAlreadyTarget;
  else if (result.truncated) text = formatUi(ui.imgPartial, { n: result.translated_blocks, m: result.total_blocks });
  if (!text) return null;
  return (
    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5" role="status">
      <i className="fa-solid fa-circle-info mr-1.5 text-slate-400"></i>
      {text}
    </p>
  );
}

export default function ImageTranslationPanel({ result, imageUrl, lang = 'vi' }) {
  const ui = getUiStrings(lang);
  const [tab, setTab] = useState('list');
  const [showOverlay, setShowOverlay] = useState(true);
  const [copied, setCopied] = useState(false);

  const blocks = [...(result?.blocks || [])].sort((a, b) => a.index - b.index);

  const copy = () => {
    const text = blocks.map(blockDisplayText).join('\n');
    Promise.resolve(navigator.clipboard?.writeText(text)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  if (!result) return null;

  const tabCls = (active) =>
    `px-2.5 py-1 text-xs font-semibold rounded-md transition ${active ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`;

  return (
    <div className="mt-2 w-full max-w-md bg-white border border-slate-200 rounded-xl p-3 space-y-2 text-left" data-testid="image-translation-panel">
      <StatusNote result={result} ui={ui} />

      {blocks.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1 bg-slate-100 p-0.5 rounded-lg" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'list'} className={tabCls(tab === 'list')} onClick={() => setTab('list')}>
                {ui.imgTabList}
              </button>
              <button type="button" role="tab" aria-selected={tab === 'overlay'} className={tabCls(tab === 'overlay')} onClick={() => setTab('overlay')}>
                {ui.imgTabOverlay}
              </button>
            </div>
            <div className="flex items-center gap-1">
              {tab === 'overlay' && (
                <button
                  type="button"
                  aria-label={ui.imgToggleOverlay}
                  title={ui.imgToggleOverlay}
                  aria-pressed={showOverlay}
                  onClick={() => setShowOverlay((v) => !v)}
                  className="w-7 h-7 rounded-md text-slate-500 hover:bg-slate-100"
                >
                  <i className={`fa-solid ${showOverlay ? 'fa-eye' : 'fa-eye-slash'}`}></i>
                </button>
              )}
              <button
                type="button"
                aria-label={ui.imgCopy}
                title={copied ? ui.imgCopied : ui.imgCopy}
                onClick={copy}
                className="w-7 h-7 rounded-md text-slate-500 hover:bg-slate-100"
              >
                <i className={`fa-solid ${copied ? 'fa-check text-emerald-600' : 'fa-copy'}`}></i>
              </button>
            </div>
          </div>

          {tab === 'list' ? (
            <ol className="space-y-1.5 max-h-72 overflow-y-auto">
              {blocks.map((b) => (
                <li key={b.index} data-testid="image-block-item" className="border border-slate-100 rounded-lg px-2.5 py-1.5">
                  <div className="text-[11px] text-slate-400 break-words">{b.original_text}</div>
                  <div className="text-sm text-slate-800 break-words" data-testid="image-block-translation">
                    {blockDisplayText(b)}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {ui[SOURCE_LABEL_KEYS[b.source]] || b.source}
                    </span>
                    {b.low_confidence && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">{ui.imgLowConfidence}</span>
                    )}
                    {b.status === 'FAILED' && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700">{ui.imgBlockFailed}</span>
                    )}
                    <SafetyBadge warning={b.safety_warning} ui={ui} />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="relative w-full rounded-lg overflow-hidden border border-slate-200">
              <img src={imageUrl} alt={ui.imgTabOverlay} className="w-full h-auto block" />
              {showOverlay &&
                blocks.map((b) => (
                  <div
                    key={b.index}
                    data-testid="image-overlay-box"
                    title={blockDisplayText(b)}
                    className={`absolute overflow-hidden bg-white/90 text-slate-900 text-[10px] leading-tight px-0.5 rounded-sm border ${
                      b.status === 'FAILED'
                        ? 'border-red-400'
                        : b.safety_warning
                          ? 'border-amber-500 border-2'
                          : b.low_confidence
                            ? 'border-dashed border-amber-500'
                            : 'border-brand-300'
                    }`}
                    style={{ left: pct(b.bbox.x), top: pct(b.bbox.y), width: pct(b.bbox.w), height: pct(b.bbox.h) }}
                  >
                    <SafetyBadge warning={b.safety_warning} ui={ui} compact />
                    {b.status === 'FAILED' ? <span className="italic text-red-700">{ui.imgBlockFailed}</span> : blockDisplayText(b)}
                  </div>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
