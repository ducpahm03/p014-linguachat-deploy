// LinguaChat Extension — 007 image translation content script (US2 T050, US3 T060).
// Remembers the right-clicked <img>, reads blob:/data: images for the service worker, and draws the
// result next to the image: a list panel + an overlay positioned in % of the displayed image.
// All OCR / translated text is untrusted → rendered with textContent only, never innerHTML.

(function initLinguaChatImageTranslate() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const isTestModule = typeof module !== 'undefined' && module.exports;
  if (window.__lcImageTranslateLoaded && !isTestModule) return;
  window.__lcImageTranslateLoaded = true;

  const TEXT = {
    pending: 'Đang dịch ảnh…',
    title: 'LinguaChat · Dịch ảnh',
    toggle: 'Bật/tắt lớp phủ',
    copy: 'Sao chép',
    copied: 'Đã chép',
    close: 'Đóng',
    noText: 'Không tìm thấy chữ trong ảnh.',
    alreadyTarget: 'Ảnh đã ở ngôn ngữ bạn chọn, không cần dịch.',
    partial: (n, m) => `Ảnh nhiều chữ: chỉ dịch ${n}/${m} đoạn đầu.`,
    failed: 'Không dịch được đoạn này',
    lowConfidence: 'Độ tin cậy thấp',
    safety: 'Cảnh báo an toàn',
    locked: 'Dịch AI ngữ cảnh & Glossary — Cần đăng nhập tài khoản LinguaChat',
    login: 'Đăng nhập qua Web',
  };
  const SOURCE_LABELS = {
    llm: 'Dịch AI',
    fallback: 'Dịch dự phòng',
    free_mt: 'Dịch miễn phí',
    cache: 'Bộ nhớ đệm',
    mock: 'Mock',
    none: 'Giữ nguyên',
  };

  let lastContextImg = null;
  const pendingByRequest = new Map(); // request_id -> img
  const entries = new Map(); // img -> { root, overlay, panel, badge, observer }

  const imgSrc = (img) => img?.currentSrc || img?.src || '';
  const pct = (v) => `${+(Number(v) * 100).toFixed(4)}%`;
  const blockDisplayText = (b) => (b.needs_translation && b.translated_text ? b.translated_text : b.original_text);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  document.addEventListener(
    'contextmenu',
    (e) => {
      const t = e.target;
      const img = t && t.tagName === 'IMG' ? t : t?.closest?.('img');
      if (img) lastContextImg = img;
    },
    true,
  );

  function findImage(srcUrl) {
    if (lastContextImg?.isConnected && (!srcUrl || imgSrc(lastContextImg) === srcUrl)) return lastContextImg;
    const match = srcUrl ? Array.from(document.images).find((i) => imgSrc(i) === srcUrl) : null;
    return match || (lastContextImg?.isConnected ? lastContextImg : null);
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
      fr.onerror = () => reject(fr.error || new Error('read failed'));
      fr.readAsDataURL(blob);
    });
  }

  async function readBlob(srcUrl) {
    try {
      const res = await fetch(srcUrl);
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const blob = await res.blob();
      return { ok: true, base64: await blobToBase64(blob), mime_type: blob.type || 'application/octet-stream' };
    } catch (err) {
      return { ok: false, error: err?.name || 'Error' };
    }
  }

  // ---------- layout ----------

  function place(entry) {
    const { img, overlay, panel, badge } = entry;
    if (!img.isConnected) {
      removeEntry(img);
      return;
    }
    const r = img.getBoundingClientRect();
    const left = r.left + window.scrollX;
    const top = r.top + window.scrollY;
    Object.assign(overlay.style, { left: `${left}px`, top: `${top}px`, width: `${r.width}px`, height: `${r.height}px` });
    if (badge) Object.assign(badge.style, { left: `${left + 6}px`, top: `${top + 6}px` });
    if (panel) {
      Object.assign(panel.style, {
        left: `${left}px`,
        top: `${top + r.height + 6}px`,
        width: `${Math.max(r.width, 260)}px`,
      });
    }
  }

  function ensureEntry(img) {
    let entry = entries.get(img);
    if (entry) return entry;
    const root = el('div', 'lc-img-root');
    root.setAttribute('data-lc-img-root', '');
    const overlay = el('div', 'lc-img-overlay');
    overlay.hidden = true;
    root.appendChild(overlay);
    document.body.appendChild(root);
    entry = { img, root, overlay, panel: null, badge: null, observer: null, raf: 0 };
    const schedule = () => {
      if (entry.raf) return;
      const raf = window.requestAnimationFrame || ((cb) => setTimeout(cb, 16));
      entry.raf = raf(() => {
        entry.raf = 0;
        place(entry);
      });
    };
    entry.schedule = schedule;
    if (typeof ResizeObserver !== 'undefined') {
      entry.observer = new ResizeObserver(schedule);
      entry.observer.observe(img);
    }
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    entries.set(img, entry);
    return entry;
  }

  function removeEntry(img) {
    const entry = entries.get(img);
    if (!entry) return;
    entry.observer?.disconnect();
    window.removeEventListener('scroll', entry.schedule, true);
    window.removeEventListener('resize', entry.schedule);
    entry.root.remove();
    entries.delete(img);
  }

  function clearPanel(entry) {
    entry.badge?.remove();
    entry.badge = null;
    entry.panel?.remove();
    entry.panel = null;
  }

  function panelShell(entry) {
    const panel = el('div', 'lc-img-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', TEXT.title);
    const head = el('div', 'lc-img-head');
    head.appendChild(el('span', 'lc-img-title', TEXT.title));
    const actions = el('div', 'lc-img-actions');
    head.appendChild(actions);
    const close = el('button', 'lc-img-btn lc-img-close', '×');
    close.type = 'button';
    close.title = TEXT.close;
    close.setAttribute('aria-label', TEXT.close);
    close.addEventListener('click', () => removeEntry(entry.img));
    actions.appendChild(close);
    panel.appendChild(head);
    entry.root.appendChild(panel);
    entry.panel = panel;
    return { panel, actions, close };
  }

  function safetyBadge(warning, compact) {
    const badge = el('span', `lc-img-safety${compact ? ' lc-img-safety--compact' : ''}`, `⚠ ${TEXT.safety}`);
    badge.title = warning;
    badge.setAttribute('role', 'note');
    badge.setAttribute('aria-label', `${TEXT.safety}: ${warning}`);
    return badge;
  }

  // ---------- states ----------

  function showPending(img) {
    const entry = ensureEntry(img);
    clearPanel(entry);
    entry.overlay.hidden = true;
    entry.overlay.replaceChildren();
    entry.badge = el('div', 'lc-img-badge', TEXT.pending);
    entry.badge.setAttribute('role', 'status');
    entry.root.appendChild(entry.badge);
    place(entry);
  }

  function renderError(img, message) {
    const entry = ensureEntry(img);
    clearPanel(entry);
    entry.overlay.hidden = true;
    const { panel } = panelShell(entry);
    const box = el('p', 'lc-img-error', message || 'Không dịch được ảnh này.');
    box.setAttribute('role', 'alert');
    panel.appendChild(box);
    place(entry);
  }

  function renderResult(img, result, lockedFeatures) {
    const entry = ensureEntry(img);
    clearPanel(entry);
    const blocks = [...(result?.blocks || [])].sort((a, b) => a.index - b.index);
    const { panel, actions, close } = panelShell(entry);

    // overlay (% of the displayed image → correct for any display size)
    entry.overlay.replaceChildren();
    for (const b of blocks) {
      const failed = b.status === 'FAILED';
      const classes = ['lc-img-box'];
      if (failed) classes.push('lc-img-box--failed');
      else if (b.safety_warning) classes.push('lc-img-box--warn');
      if (b.low_confidence) classes.push('lc-img-box--low');
      const box = el('div', classes.join(' '));
      Object.assign(box.style, { left: pct(b.bbox.x), top: pct(b.bbox.y), width: pct(b.bbox.w), height: pct(b.bbox.h) });
      box.title = blockDisplayText(b) || '';
      if (b.safety_warning) box.appendChild(safetyBadge(b.safety_warning, true));
      box.appendChild(el('span', failed ? 'lc-img-box-failed' : 'lc-img-box-text', failed ? TEXT.failed : blockDisplayText(b)));
      entry.overlay.appendChild(box);
    }
    entry.overlay.hidden = blocks.length === 0;

    if (blocks.length) {
      const toggle = el('button', 'lc-img-btn lc-img-toggle', '◐');
      toggle.type = 'button';
      toggle.title = TEXT.toggle;
      toggle.setAttribute('aria-label', TEXT.toggle);
      toggle.addEventListener('click', () => {
        entry.overlay.hidden = !entry.overlay.hidden;
        toggle.setAttribute('aria-pressed', String(!entry.overlay.hidden));
      });
      const copy = el('button', 'lc-img-btn lc-img-copy', '⧉');
      copy.type = 'button';
      copy.title = TEXT.copy;
      copy.setAttribute('aria-label', TEXT.copy);
      copy.addEventListener('click', () => {
        const text = blocks.map(blockDisplayText).join('\n');
        Promise.resolve(navigator.clipboard?.writeText(text))
          .then(() => {
            copy.title = TEXT.copied;
          })
          .catch(() => undefined);
      });
      actions.insertBefore(copy, close);
      actions.insertBefore(toggle, copy);
    }

    let note = null;
    if (result?.status === 'NO_TEXT') note = TEXT.noText;
    else if (result?.status === 'ALREADY_TARGET_LANG') note = TEXT.alreadyTarget;
    else if (result?.truncated) note = TEXT.partial(result.translated_blocks, result.total_blocks);
    if (note) panel.appendChild(el('p', 'lc-img-note', note));

    if (Array.isArray(lockedFeatures) && lockedFeatures.length) {
      const banner = el('div', 'lc-img-locked');
      banner.appendChild(el('span', 'lc-img-locked-text', `🔒 ${TEXT.locked}`));
      const login = el('button', 'lc-img-login', TEXT.login);
      login.type = 'button';
      login.addEventListener('click', () => {
        try {
          chrome.runtime.sendMessage({ type: 'OPEN_WEB_LOGIN' });
        } catch {}
      });
      banner.appendChild(login);
      panel.appendChild(banner);
    }

    if (blocks.length) {
      const list = el('ol', 'lc-img-list');
      for (const b of blocks) {
        const item = el('li', 'lc-img-item');
        item.appendChild(el('div', 'lc-img-orig', b.original_text));
        item.appendChild(el('div', 'lc-img-trans', blockDisplayText(b)));
        const tags = el('div', 'lc-img-tags');
        tags.appendChild(el('span', 'lc-img-tag', SOURCE_LABELS[b.source] || b.source));
        if (b.low_confidence) tags.appendChild(el('span', 'lc-img-tag lc-img-tag--low', TEXT.lowConfidence));
        if (b.status === 'FAILED') tags.appendChild(el('span', 'lc-img-tag lc-img-tag--failed', TEXT.failed));
        if (b.safety_warning) tags.appendChild(safetyBadge(b.safety_warning, false));
        item.appendChild(tags);
        list.appendChild(item);
      }
      panel.appendChild(list);
    }
    place(entry);
  }

  function targetImage(msg) {
    return pendingByRequest.get(msg.request_id) || findImage(msg.src_url);
  }

  async function handleImageMessage(msg) {
    switch (msg?.type) {
      case 'LC_IMAGE_PING':
        return { ok: true };
      case 'LC_IMAGE_READ_BLOB':
        return readBlob(msg.src_url);
      case 'LC_IMAGE_ELEMENT_RECT': {
        const img = findImage(msg.src_url);
        if (!img) return { ok: false };
        const r = img.getBoundingClientRect();
        return { ok: true, rect: { x: r.left, y: r.top, width: r.width, height: r.height }, dpr: window.devicePixelRatio || 1 };
      }
      case 'LC_IMAGE_TRANSLATE_START': {
        const img = findImage(msg.src_url);
        if (!img) return { ok: false };
        pendingByRequest.set(msg.request_id, img);
        showPending(img);
        return { ok: true };
      }
      case 'LC_IMAGE_TRANSLATE_RESULT': {
        const img = targetImage(msg);
        pendingByRequest.delete(msg.request_id);
        if (!img) return { ok: false };
        renderResult(img, msg.result, msg.locked_features);
        return { ok: true };
      }
      case 'LC_IMAGE_TRANSLATE_ERROR': {
        const img = targetImage(msg);
        pendingByRequest.delete(msg.request_id);
        if (!img) return { ok: false };
        renderError(img, msg.message);
        return { ok: true };
      }
      default:
        return undefined;
    }
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!String(msg?.type || '').startsWith('LC_IMAGE_')) return false;
      handleImageMessage(msg).then(sendResponse, () => sendResponse({ ok: false }));
      return true;
    });
  }

  if (isTestModule) {
    module.exports = { handleImageMessage, blockDisplayText, findImage };
  }
})();
