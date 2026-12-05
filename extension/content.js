// LinguaChat Browser Extension — Content Script (003-chrome-extension + 005-writing-copilot)
// Multi-platform Dual Translator (Telegram, Messenger, Zalo, Gmail, Selection) + Shadow DOM Writing Copilot (✨ LC)

(() => {
  const MAX_BATCH_SIZE = 15;
  const translationCache = new Map();
  let isBatchInFlight = false;
  let scanTimer = null;

  let currentSession = { mode: 'guest', access_token: null, web_app_url: 'http://localhost:5173' };
  let currentPrefs = {
    enabled_global: true,
    disabled_hosts: [],
    target_lang: 'vi',
    translation_tier: 'auto_vip_or_free',
    layout: 'side-by-side',
    default_tone: 'fix_only',
    read_context: true,
  };

  function detectPlatform(hostname = typeof window !== 'undefined' ? window.location.hostname : '') {
    if (hostname.includes('telegram.org')) return 'telegram';
    if (hostname.includes('messenger.com') || hostname.includes('facebook.com')) return 'messenger';
    if (hostname.includes('zalo.me')) return 'zalo';
    if (hostname.includes('mail.google.com')) return 'gmail';
    if (hostname.includes('discord.com')) return 'discord';
    return 'web';
  }

  function getSelectorsForPlatform(platform) {
    if (platform === 'telegram') {
      return {
        messages: '.bubble:not(.service):not(.is-date) .message, .Message:not(.service) .text-content',
        input: '.input-message-input, [contenteditable="true"]',
      };
    }
    if (platform === 'messenger') {
      return {
        messages: '[role="main"] div[data-scope="messages_table"] [dir="auto"], [role="main"] [role="row"] [dir="auto"]',
        input: '[contenteditable="true"][role="textbox"]',
      };
    }
    if (platform === 'zalo') {
      return {
        messages:
          '#messageViewContainer .text, #messageViewContainer [data-id="txt_Msg"], #messageViewContainer [class*="text-message"] .text, .card--text .text, .chat-message__content',
        input: '#richInput, [contenteditable="true"], textarea',
      };
    }
    if (platform === 'gmail') {
      return {
        messages: '.a3s.aiL',
        input: 'div[aria-label="Message Body"][contenteditable="true"], textarea',
      };
    }
    if (platform === 'discord') {
      return {
        messages: '[id^="message-content-"], ol[data-list-id="chat-messages"] [class*="messageContent_"]',
        input: '[data-slate-editor="true"][role="textbox"]',
      };
    }
    return { messages: '', input: 'textarea, input[type="text"], [contenteditable="true"]' };
  }

  function isNonLinguistic(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return true;
    const withoutUrls = trimmed.replace(/https?:\/\/\S+/gi, '').trim();
    if (!withoutUrls) return true;
    return !/\p{L}/u.test(withoutUrls);
  }

  function extractPureText(msgEl) {
    if (!msgEl) return '';
    const transSpan = msgEl.querySelector?.('.translatable-message');
    const sourceEl = transSpan || msgEl;
    const clone = sourceEl.cloneNode(true);
    clone
      .querySelectorAll('.time, .inner-time, .MessageMeta, .message-time, .reactions, .reply, .quote, .name, .peer-title, .lc-dual-row')
      .forEach((el) => el.remove());
    return (clone.innerText !== undefined ? clone.innerText : clone.textContent || '').trim();
  }

  function isInViewport(el) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const margin = 250;
    return rect.bottom >= -margin && rect.top <= window.innerHeight + margin;
  }

  function isSiteEnabled() {
    if (typeof window === 'undefined' || !currentPrefs.enabled_global) return false;
    const host = window.location?.hostname || '';
    return !(currentPrefs.disabled_hosts || []).includes(host);
  }

  function isVipActive() {
    return currentSession.mode === 'vip' && Boolean(currentSession.access_token);
  }

  function showVipGatePrompt(message = 'Tính năng VIP — Cần đăng nhập LinguaChat qua Web.') {
    document.querySelectorAll('.lc-vip-toast').forEach((el) => el.remove());
    const toast = document.createElement('div');
    toast.className = 'lc-vip-toast';
    const span = document.createElement('span');
    span.textContent = message;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Đăng nhập qua Web';
    btn.addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_WEB_LOGIN' });
      toast.remove();
    });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.style.background = 'transparent';
    closeBtn.addEventListener('click', () => toast.remove());
    toast.append(span, btn, closeBtn);
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 6000);
  }

  function applyTextToInput(inputEl, newText) {
    if (!inputEl) return false;
    const text = String(newText || '');
    if (inputEl.tagName === 'TEXTAREA' || inputEl.tagName === 'INPUT') {
      inputEl.value = text;
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    if (inputEl.isContentEditable || inputEl.getAttribute?.('contenteditable') === 'true') {
      inputEl.textContent = text;
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    return false;
  }

  function injectDualRow(node, item, options = {}) {
    if (!node || node.querySelector('.lc-dual-row')) return null;

    const layout = options.layout || currentPrefs.layout || 'side-by-side';
    const platform = options.platform || detectPlatform();
    const source = String(item.source || 'free_mt').toLowerCase();
    const engine = String(item.engine || 'FREE_MT').toUpperCase();
    const isVip = options.isVip !== undefined ? options.isVip : isVipActive();

    const row = document.createElement('div');
    row.className = `lc-dual-row lc-platform-${platform} ${layout === 'stacked' ? 'layout-stacked' : 'layout-side-by-side'}`;

    const header = document.createElement('div');
    header.className = 'lc-dual-header';

    const badge = document.createElement('span');
    badge.className = `lc-source-badge lc-badge-${source}`;
    badge.textContent = source === 'llm' ? 'AI' : source === 'free_mt' ? 'MT' : engine;

    const actions = document.createElement('span');
    actions.className = 'lc-dual-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'lc-action-btn';
    editBtn.textContent = isVip ? '✎ Sửa' : '🔒 VIP';
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!isVipActive()) {
        showVipGatePrompt('Tính năng VIP — Đăng nhập để bật AI, Glossary & Sửa HITL.');
        return;
      }
      openInlineHitlEditor(row, node, item);
    });

    actions.appendChild(editBtn);
    header.append(badge, actions);

    const body = document.createElement('div');
    body.className = 'lc-dual-text';
    body.textContent = item.text || '';

    row.append(header, body);

    if (Array.isArray(item.glossary_terms) && item.glossary_terms.length > 0) {
      const gWrap = document.createElement('div');
      gWrap.className = 'lc-glossary-chips';
      item.glossary_terms.forEach((g) => {
        const chip = document.createElement('span');
        chip.className = 'lc-glossary-chip';
        chip.textContent = `${g.source_term} → ${g.target_term}`;
        gWrap.appendChild(chip);
      });
      row.appendChild(gWrap);
    }

    node.dataset.lcTrans = 'done';
    node.appendChild(row);
    return row;
  }

  function openInlineHitlEditor(row, node, item) {
    const existing = row.querySelector('.lc-hitl-editor');
    if (existing) {
      existing.remove();
      return;
    }
    const origText = extractPureText(node);
    const editor = document.createElement('div');
    editor.className = 'lc-hitl-editor';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'lc-hitl-input';
    input.value = item.text || '';
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        editor.remove();
      }
    });

    const ratingSelect = document.createElement('select');
    ratingSelect.className = 'lc-hitl-input';
    ratingSelect.setAttribute('aria-label', 'Đánh giá chất lượng bản dịch');
    [
      ['5', '⭐⭐⭐⭐⭐ Rất chuẩn (5/5)'],
      ['4', '⭐⭐⭐⭐ Tốt (4/5)'],
      ['3', '⭐⭐⭐ Tạm ổn (3/5)'],
      ['2', '⭐⭐ Cần cải thiện (2/5)'],
      ['1', '⭐ Sai nghĩa (1/5)'],
    ].forEach(([v, lbl]) => {
      const opt = document.createElement('option');
      opt.value = v;
      opt.textContent = lbl;
      ratingSelect.appendChild(opt);
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'lc-action-btn lc-btn-save';
    saveBtn.textContent = 'Lưu (30p)';
    saveBtn.addEventListener('click', () => {
      const nextVal = input.value.trim();
      if (!nextVal) return;
      chrome.runtime.sendMessage(
        {
          type: 'HITL_OVERRIDE',
          payload: {
            platform: detectPlatform(),
            room_key: computeRoomKey(),
            source_lang: item.detected_lang || 'auto',
            target_lang: currentPrefs.target_lang || 'vi',
            original_text: origText,
            new_translation: nextVal,
            rating_score: Number(ratingSelect.value) || 5,
          },
        },
        (res) => {
          if (res?.success) {
            const textEl = row.querySelector('.lc-dual-text');
            if (textEl) textEl.textContent = nextVal;
            const badgeEl = row.querySelector('.lc-source-badge');
            if (badgeEl) {
              badgeEl.className = 'lc-source-badge lc-badge-user_edit';
              badgeEl.textContent = 'USER_EDIT';
            }
            translationCache.set(cacheKeyFor(origText), { text: nextVal, engine: 'USER_EDIT', source: 'user_edit' });
            editor.remove();
          } else {
            showVipGatePrompt(res?.message || 'Không lưu được bản sửa HITL.');
          }
        },
      );
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'lc-action-btn';
    cancelBtn.textContent = 'Hủy';
    cancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      editor.remove();
    });

    const btnRow = document.createElement('div');
    btnRow.className = 'lc-hitl-btn-row';
    btnRow.append(cancelBtn, saveBtn);
    editor.append(input, ratingSelect, btnRow);
    row.appendChild(editor);
  }

  function computeRoomKey() {
    const raw = `${window.location.hostname}${window.location.pathname}${window.location.hash}`;
    return raw.slice(0, 120) || 'default-room';
  }

  function cacheKeyFor(text) {
    const tier = isVipActive() && currentPrefs.translation_tier !== 'free_only' ? 'vip' : 'guest';
    return `${tier}:${currentPrefs.target_lang}:${text}`;
  }

  function collectRecentContext(allNodes) {
    if (!currentPrefs.read_context) return [];
    const ctx = [];
    for (let i = Math.max(0, allNodes.length - 6); i < allNodes.length; i++) {
      const t = extractPureText(allNodes[i]);
      if (t && !isNonLinguistic(t)) ctx.push(t.slice(0, 400));
    }
    return ctx.slice(-6);
  }

  function scheduleScan(delay = 250) {
    if (!isSiteEnabled()) return;
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanVisibleAndBatchTranslate();
    }, delay);
  }

  function scanVisibleAndBatchTranslate() {
    if (!isSiteEnabled() || isBatchInFlight) return;
    const platform = detectPlatform();
    const { messages } = getSelectorsForPlatform(platform);
    if (!messages) return;

    const nodes = Array.from(document.querySelectorAll(messages));
    const toTranslate = [];

    for (const node of nodes) {
      if (node.dataset.lcTrans || node.querySelector('.lc-dual-row')) continue;
      if (
        node.closest(
          '.reply, .quote, .quote-banner, .quote-banner-content, .msg-item__quote, .pin-message, .chat-date, [class*="repliedMessage_"], [class*="repliedTextPreview_"], [class*="systemMessage_"], .lc-dual-row, [role="navigation"], [role="banner"], [role="complementary"]',
        )
      ) {
        continue;
      }
      // Avoid duplicate translation on nested message containers (Messenger / Zalo / Discord)
      if (platform === 'messenger' && node.querySelector('[dir="auto"]')) continue;
      if (platform === 'zalo' && node.querySelector('.text')) continue;
      if (node.parentElement?.closest('[data-lc-trans]')) continue;
      if (!isInViewport(node)) continue;

      const rawText = extractPureText(node);
      if (!rawText || isNonLinguistic(rawText)) {
        node.dataset.lcTrans = 'skip';
        continue;
      }

      const key = cacheKeyFor(rawText);
      if (translationCache.has(key)) {
        injectDualRow(node, translationCache.get(key));
        continue;
      }

      toTranslate.push({ node, rawText, key });
      if (toTranslate.length >= MAX_BATCH_SIZE) break;
    }

    if (toTranslate.length === 0) return;
    isBatchInFlight = true;
    toTranslate.forEach((it) => {
      it.node.dataset.lcTrans = 'processing';
    });

    const recentContext = collectRecentContext(nodes);
    chrome.runtime.sendMessage(
      {
        type: 'TRANSLATE_BATCH',
        texts: toTranslate.map((it) => it.rawText),
        targetLang: currentPrefs.target_lang || 'vi',
        platform,
        roomKey: computeRoomKey(),
        recentContext,
      },
      (res) => {
        isBatchInFlight = false;
        if (!res?.success || !Array.isArray(res.results)) {
          toTranslate.forEach((it) => delete it.node.dataset.lcTrans);
          return;
        }
        res.results.forEach((item, idx) => {
          const entry = toTranslate[idx];
          if (!entry) return;
          if (item?.text && item.text !== entry.rawText) {
            translationCache.set(entry.key, item);
            injectDualRow(entry.node, item);
          } else {
            entry.node.dataset.lcTrans = 'skip';
          }
        });
      },
    );
  }

  // ==================== Shadow DOM Writing Copilot (005 Unified) ====================

  function isOwnWebApp() {
    try {
      const webOrigin = new URL(currentSession.web_app_url || 'http://localhost:5173').origin;
      return window.location.origin === webOrigin;
    } catch {
      return false;
    }
  }

  function findActiveInput() {
    const active = document.activeElement;
    if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT' || active.isContentEditable)) {
      return active;
    }
    const { input } = getSelectorsForPlatform(detectPlatform());
    return input ? document.querySelector(input) : null;
  }

  function openWritingCopilotPopover() {
    if (isOwnWebApp()) return;
    if (!isVipActive()) {
      showVipGatePrompt('Writing Copilot (✨ LC) là tính năng VIP — Hãy đăng nhập qua Web.');
      return;
    }

    const inputEl = findActiveInput();
    const draft = inputEl
      ? (inputEl.value !== undefined ? inputEl.value : inputEl.textContent || '').trim()
      : (window.getSelection?.().toString() || '').trim();

    if (!draft) {
      showVipGatePrompt('Hãy gõ câu nháp vào ô chat hoặc bôi đen đoạn text trước khi bấm ✨ LC.');
      return;
    }

    document.getElementById('lc-copilot-host')?.remove();
    const host = document.createElement('div');
    host.id = 'lc-copilot-host';
    host.style.cssText = 'position:fixed;bottom:70px;right:20px;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });

    const wrap = document.createElement('div');
    wrap.style.cssText = 'width:340px;background:#fff;border:1px solid #cbd5e1;border-radius:12px;padding:12px;box-shadow:0 12px 30px rgba(0,0,0,.22);font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;';

    const title = document.createElement('div');
    title.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:8px;';
    title.innerHTML = '<span>✨ LinguaChat Writing Copilot</span>';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.style.cssText = 'border:none;background:none;cursor:pointer;font-size:13px;';
    closeBtn.onclick = () => host.remove();
    title.appendChild(closeBtn);

    const status = document.createElement('div');
    status.textContent = 'Đang phân tích & chuốt câu...';
    const resultBox = document.createElement('div');
    resultBox.style.cssText = 'margin-top:8px;';
    wrap.append(title, status, resultBox);
    shadow.appendChild(wrap);
    document.body.appendChild(host);

    const { messages } = getSelectorsForPlatform(detectPlatform());
    const nodes = messages ? Array.from(document.querySelectorAll(messages)) : [];
    const recentContext = collectRecentContext(nodes);

    chrome.runtime.sendMessage(
      {
        type: 'WRITING_ASSIST',
        payload: {
          text: draft,
          target_lang: currentPrefs.target_lang === 'vi' ? 'en' : currentPrefs.target_lang || 'en',
          native_lang: (currentSession.user?.preferred_lang || 'vi').toLowerCase(),
          tone: currentPrefs.default_tone || 'fix_only',
          recent_messages: recentContext,
        },
      },
      (res) => {
        if (!res?.success || !res.data) {
          status.textContent = res?.message || 'Không thể chuốt câu lúc này.';
          return;
        }
        const d = res.data;
        status.textContent = d.source === 'fallback' ? '⚠️ FALLBACK (Không tốn phí AI)' : '✅ Gợi ý từ LinguaChat AI';
        resultBox.innerHTML = '';

        const correctedP = document.createElement('div');
        correctedP.style.cssText = 'padding:8px;background:#f1f5f9;border-radius:8px;font-weight:600;margin-bottom:6px;';
        correctedP.textContent = d.corrected_text || draft;
        resultBox.appendChild(correctedP);

        if (d.back_translation) {
          const bt = document.createElement('div');
          bt.style.cssText = 'font-size:11px;color:#475569;margin-bottom:6px;';
          bt.textContent = `Dịch ngược: ${d.back_translation}`;
          resultBox.appendChild(bt);
        }

        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.textContent = 'Áp dụng vào ô nhập';
        applyBtn.style.cssText = 'width:100%;padding:7px;border:none;border-radius:8px;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;';
        applyBtn.onclick = () => {
          if (inputEl) applyTextToInput(inputEl, d.corrected_text);
          host.remove();
        };
        resultBox.appendChild(applyBtn);
      },
    );
  }

  function mountFloatingCopilotButton() {
    if (isOwnWebApp() || document.getElementById('lc-floating-copilot-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'lc-floating-copilot-btn';
    btn.type = 'button';
    btn.textContent = '✨ LC';
    btn.title = 'LinguaChat Writing Copilot (Ctrl+Shift+G)';
    btn.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:2147483646;padding:6px 10px;border-radius:999px;border:1px solid #cbd5e1;background:#0f172a;color:#fff;font-size:11px;font-weight:700;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.2);';
    btn.onclick = openWritingCopilotPopover;
    document.body?.appendChild(btn);
  }

  function init() {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.get(['session', 'prefs'], (data) => {
        if (data?.session) currentSession = { ...currentSession, ...data.session };
        if (data?.prefs) currentPrefs = { ...currentPrefs, ...data.prefs };
        if (isSiteEnabled()) scheduleScan(150);
        // Writing Copilot floating icon & Ctrl+Shift+G are handled by writing-copilot.js
      });

      chrome.storage.onChanged?.addListener((changes) => {
        if (changes.session?.newValue) {
          currentSession = { ...currentSession, ...changes.session.newValue };
        }
        if (changes.prefs?.newValue) {
          const prevLang = currentPrefs.target_lang;
          const prevTier = currentPrefs.translation_tier;
          currentPrefs = { ...currentPrefs, ...changes.prefs.newValue };
          if (currentPrefs.target_lang !== prevLang || currentPrefs.translation_tier !== prevTier) {
            document.querySelectorAll('.lc-dual-row').forEach((el) => el.remove());
            document.querySelectorAll('[data-lc-trans]').forEach((el) => delete el.dataset.lcTrans);
          } else {
            document.querySelectorAll('.lc-dual-row').forEach((el) => {
              el.classList.toggle('layout-stacked', currentPrefs.layout === 'stacked');
              el.classList.toggle('layout-side-by-side', currentPrefs.layout !== 'stacked');
            });
          }
          if (isSiteEnabled()) scheduleScan(100);
        }
      });

      chrome.runtime?.onMessage?.addListener((msg) => {
        if (msg?.type === 'LC_SESSION_UPDATED' && msg.session) {
          currentSession = { ...currentSession, ...msg.session };
        }
      });
    }

    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('scroll', () => scheduleScan(200), true);
    }

    if (typeof MutationObserver !== 'undefined' && document.body && typeof module === 'undefined') {
      const obs = new MutationObserver(() => scheduleScan(250));
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (typeof document !== 'undefined' && typeof chrome !== 'undefined' && chrome.storage?.local) {
    init();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      detectPlatform,
      getSelectorsForPlatform,
      isNonLinguistic,
      extractPureText,
      applyTextToInput,
      injectDualRow,
    };
  }
})();
