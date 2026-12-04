/* global chrome */
(function () {
  'use strict';

  const MAX_CONTEXT_ITEMS = 6;
  const MAX_CONTEXT_CHARS = 400;

  const SUPPORTED_FLOATING_ICON_HOSTS = [
    'messenger.com',
    'chat.zalo.me',
    'web.telegram.org',
    'mail.google.com',
    'discord.com',
    'www.facebook.com'
  ];

  function isSupportedFloatingIconHost(hostname) {
    const host = String(hostname || (typeof window !== 'undefined' ? window.location?.hostname : '') || '')
      .toLowerCase()
      .trim();
    if (!host) return false;
    return SUPPORTED_FLOATING_ICON_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  }

  function isLinguaChatWebApp(hrefOrHost) {
    const raw = String(hrefOrHost || (typeof window !== 'undefined' ? window.location?.href : '') || '').toLowerCase();
    if (!raw) return false;
    return (
      raw.includes('localhost:5173') ||
      raw.includes('127.0.0.1:5173') ||
      raw.includes('linguachat.ai') ||
      raw.includes('linguachat.app') ||
      raw.includes('linguachat.vercel.app')
    );
  }

  function resolveEffectiveTone(popoverTone, popupDefaultTone) {
    const valid = new Set(['fix_only', 'professional', 'friendly', 'concise']);
    if (popoverTone && valid.has(popoverTone)) return popoverTone;
    if (popupDefaultTone && valid.has(popupDefaultTone)) return popupDefaultTone;
    return 'fix_only';
  }

  function detectUncertainPasswordSpans(text) {
    if (!text || typeof text !== 'string') return [];
    const spans = [];
    const pattern =
      /\b(?:mật khẩu|mat khau|password|passwd|pass|mk|pw)\b(?:\s+(?:mới|moi|của|cua|mình|minh|tôi|toi|is|là|la|nhé|nhe))*\s*(?:là|la|is|:|=)?\s*([^\s,;.!?]{4,40})/gi;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const candidate = (match[1] || '').trim();
      if (!candidate) continue;
      if (/^(là|la|is|của|cua|mới|moi|nhé|nhe|nha|vậy|vay|gì|gi|what|the|my)$/i.test(candidate)) {
        continue;
      }
      const start = match.index + match[0].lastIndexOf(candidate);
      spans.push({ value: candidate, start, end: start + candidate.length });
    }
    return spans;
  }

  function sanitizeContextList(items) {
    return items
      .map((s) => String(s || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(-MAX_CONTEXT_ITEMS)
      .map((s) => s.slice(0, MAX_CONTEXT_CHARS));
  }

  /**
   * 4 Platform Adapters (Messenger, Zalo Web, Telegram Web, Gmail thread-only) + Selection fallback (FR-011).
   */
  function extractContextForPage(hostname, doc, win, readContextEnabled = true) {
    if (!readContextEnabled) return [];
    const host = String(hostname || '').toLowerCase();

    // Always prioritize explicit user text selection if present
    try {
      const sel = win?.getSelection?.()?.toString?.()?.trim();
      if (sel) {
        return sanitizeContextList([sel]);
      }
    } catch {
      // ignore selection access errors
    }

    if (!doc) return [];

    // 1. Messenger
    if (host.includes('messenger.com')) {
      const nodes = doc.querySelectorAll(
        '[role="main"] [data-scope="messages_table"] [dir="auto"], [role="main"] [role="row"] [dir="auto"]',
      );
      return sanitizeContextList(Array.from(nodes).map((n) => n.textContent));
    }

    // 2. Zalo Web
    if (host.includes('chat.zalo.me')) {
      const nodes = doc.querySelectorAll('#messageViewContainer .text, .chat-message .text');
      return sanitizeContextList(Array.from(nodes).map((n) => n.textContent));
    }

    // 3. Telegram Web
    if (host.includes('web.telegram.org')) {
      const nodes = doc.querySelectorAll('.messages-container .text-content, .Message .text-content');
      return sanitizeContextList(Array.from(nodes).map((n) => n.textContent));
    }

    // 4. Gmail — strictly open thread messages ONLY (excludes inbox list .zA and sidebar)
    if (host.includes('mail.google.com')) {
      const main = doc.querySelector('[role="main"]');
      if (!main) return [];
      const threadNodes = main.querySelectorAll('.adn .a3s, .h7 .a3s');
      return sanitizeContextList(Array.from(threadNodes).map((n) => n.textContent));
    }

    return [];
  }

  function readTextFromElement(el) {
    if (!el) return '';
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      return el.value || '';
    }
    const raw = el.innerText || el.textContent || '';
    return raw.replace(/\u200B/g, '');
  }

  function preserveUserMentions(originalDraft, polishedText) {
    if (!originalDraft || !polishedText) return polishedText;
    const mentions = [];
    const inlineMatches = originalDraft.match(/@[\p{L}\p{N}_.-]+/gu) || [];
    for (const m of inlineMatches) {
      if (!mentions.includes(m)) mentions.push(m);
    }
    if (mentions.length === 0) return polishedText;
    const missing = mentions.filter((m) => !polishedText.toLowerCase().includes(m.toLowerCase()));
    if (missing.length === 0) return polishedText;
    return `${missing.join(' ')} ${polishedText}`.trim();
  }

  function getVisibleNodeText(n) {
    if (!n) return '';
    const raw = typeof n.innerText === 'string' && n.innerText.trim() ? n.innerText : n.textContent || '';
    return raw.replace(/[\u200B\uFEFF]/g, '').trim();
  }

  function getCleanMentionLabel(mNode) {
    if (!mNode) return '';
    // On Discord Slate, [data-slate-void="true"] wraps both the visible .mention pill ("@nHiu")
    // and a visually-hidden username span ("nhiu"). Read only the visible mention pill when present!
    if (mNode.matches?.('[data-slate-void="true"]')) {
      const innerPill = mNode.querySelector?.('[class*="mention"], [data-mention], span[contenteditable="false"]');
      if (innerPill && innerPill !== mNode) {
        const innerTxt = getVisibleNodeText(innerPill);
        if (innerTxt.startsWith('@')) return innerTxt;
      }
    }
    const full = getVisibleNodeText(mNode);
    // Guard against duplicated hidden-username suffixes like "@nHiu nhiu" -> "@nHiu"
    const parts = full.split(/\s+/).filter(Boolean);
    if (parts.length === 2 && parts[0].startsWith('@') && parts[0].slice(1).toLowerCase() === parts[1].toLowerCase()) {
      return parts[0];
    }
    return full;
  }

  function findMentionNodes(el) {
    if (!el || !el.querySelectorAll) return [];
    const nodes = Array.from(
      el.querySelectorAll(
        '[data-slate-void="true"], [data-node-view-wrapper], span[data-node-view-content], span[contenteditable="false"], span[data-mention], span[data-lexical-mention], span[data-entity-type="mention"], [data-entity-type*="Mention"], [data-entity-type*="mention"], a[data-peer-id], span[data-peer-id], a[data-user-id], span[data-user-id], a.text-entity-link, a[class*="mention"], span[class*="mention"], span.mention, a.mention',
      ),
    );
    const matched = nodes.filter((n) => {
      if (n.tagName === 'DIV') return false;
      const txt = getCleanMentionLabel(n);
      const wordCount = txt.split(/\s+/).filter(Boolean).length;
      const hasExplicitMentionAttr = Boolean(
        n.hasAttribute?.('data-node-view-wrapper') ||
          n.hasAttribute?.('data-node-view-content') ||
          n.hasAttribute?.('data-peer-id') ||
          n.hasAttribute?.('data-user-id') ||
          /mention/i.test(n.getAttribute?.('data-entity-type') || '') ||
          n.hasAttribute?.('data-lexical-mention') ||
          n.hasAttribute?.('data-mention'),
      );
      if (hasExplicitMentionAttr) {
        return txt.length >= 1 && txt.length <= 40 && wordCount <= 5;
      }
      return txt.startsWith('@') && txt.length >= 2 && txt.length <= 35 && wordCount <= 5;
    });
    // Keep only outermost mention chips (avoid matching both outer [data-slate-void] and inner span)
    return matched.filter((n) => !matched.some((other) => other !== n && other.contains(n)));
  }

  /**
   * Splits leading interactive @mention chips (including multi-word names like "@Nguyễn Hoàng Anh")
   * from the actual draft body so AI never translates/mangles the tagged person's name.
   */
  function extractDraftWithoutLeadingMentions(el) {
    const fullText = readTextFromElement(el);
    if (!el || el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      return { mentionPrefix: '', bodyText: fullText };
    }
    const mentionNodes = findMentionNodes(el);
    if (mentionNodes.length === 0) {
      return { mentionPrefix: '', bodyText: fullText };
    }
    const prefixes = [];
    const seen = new Set();
    let body = fullText;
    for (const mNode of mentionNodes) {
      const cleanLabel = getCleanMentionLabel(mNode);
      const rawVoidText = getVisibleNodeText(mNode);
      if (!cleanLabel) continue;
      const key = cleanLabel.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        prefixes.push(cleanLabel);
      }
      // Strip the full void text (including any hidden username like "@nHiu nhiu") from body
      for (const candidate of [rawVoidText, cleanLabel]) {
        if (!candidate) continue;
        const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        body = body.replace(new RegExp(`^\\s*${escaped}\\s*`, 'i'), '');
      }
    }
    return {
      mentionPrefix: prefixes.join(' '),
      bodyText: body.trim(),
    };
  }

  /**
   * Fills text into textarea/input OR contenteditable (including Messenger Lexical / Draft.js / Gmail)
   * accurately WITHOUT auto-sending (SC-004), while preserving @mention chips/tags.
   */
  function applyTextToElement(el, nextText) {
    if (!el || typeof nextText !== 'string') return false;
    try {
      const ownerDoc = el.ownerDocument || (typeof document !== 'undefined' ? document : null);
      const ownerWin = ownerDoc?.defaultView || (typeof window !== 'undefined' ? window : null);
      const existingText = readTextFromElement(el);
      const finalText = preserveUserMentions(existingText, nextText);

      if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
        el.focus?.();
        const proto =
          el.tagName === 'TEXTAREA'
            ? ownerWin?.HTMLTextAreaElement?.prototype
            : ownerWin?.HTMLInputElement?.prototype;
        const nativeSetter = proto ? Object.getOwnPropertyDescriptor(proto, 'value')?.set : null;
        if (nativeSetter) {
          nativeSetter.call(el, finalText);
        } else {
          el.value = finalText;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }

      const ceAttr = el.getAttribute?.('contenteditable');
      const isZaloRichInput = el.id === 'richInput';
      if (isZaloRichInput || el.isContentEditable || (ceAttr !== null && ceAttr !== undefined && ceAttr !== 'false')) {
        // Zalo Web flips #richInput to contenteditable="false" on blur; re-activate only when needed!
        if (isZaloRichInput) {
          if (el.getAttribute('contenteditable') === 'false') {
            el.setAttribute('contenteditable', 'true');
            try {
              el.click?.();
            } catch {
              // ignore
            }
          }
          el.focus?.();
        }
        // On Zalo Web (#richInput), operate directly on #input_line_0 if present
        const workRoot = isZaloRichInput ? el.querySelector?.('#input_line_0') || el : el;
        const mentionNodes = findMentionNodes(workRoot);
        let textToInsert = nextText;

        // If the platform has interactive @mention DOM chips (Messenger/Zalo/Telegram/Discord), keep those chips intact
        // and only replace the text AFTER the last mention node!
        if (mentionNodes.length > 0) {
          for (const mNode of mentionNodes) {
            for (const mText of [getVisibleNodeText(mNode), getCleanMentionLabel(mNode)]) {
              if (mText) {
                const escaped = mText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                textToInsert = textToInsert.replace(new RegExp(`^@?${escaped}\\s*`, 'i'), '');
              }
            }
          }
          textToInsert = ` ${textToInsert.trim()}`;
        } else {
          textToInsert = finalText;
        }

        // On Zalo Web (#richInput), replace ONLY the text after any @mention chip (walking up to direct child of workRoot)
        // and verify that old text is actually removed (not left behind when paste appends).
        if (isZaloRichInput) {
          if (ownerDoc && ownerWin) {
            const hasMention =
              mentionNodes.length > 0 && workRoot.contains(mentionNodes[mentionNodes.length - 1]);
            let topMention = hasMention ? mentionNodes[mentionNodes.length - 1] : null;
            while (topMention && topMention.parentNode && topMention.parentNode !== workRoot) {
              topMention = topMention.parentNode;
            }

            // Compute old body text (excluding leading @mentions) so we can verify it was truly removed
            const oldBodyText = extractDraftWithoutLeadingMentions(el).bodyText.trim();
            const newTrimmed = textToInsert.trim();

            // Remove extra lines (#input_line_1, #input_line_2...) if user had multi-line draft
            if (workRoot !== el) {
              Array.from(el.children).forEach((child) => {
                if (child !== workRoot) child.remove();
              });
            }

            const selectAfterMentionOrAll = () => {
              const r = ownerDoc.createRange();
              if (topMention && workRoot.contains(topMention)) {
                r.setStartAfter(topMention);
                r.setEnd(workRoot, workRoot.childNodes.length);
              } else {
                r.selectNodeContents(workRoot);
              }
              const s = ownerWin.getSelection?.();
              if (s) {
                s.removeAllRanges();
                s.addRange(r);
              }
              try {
                ownerDoc.dispatchEvent(new Event('selectionchange'));
              } catch {
                // ignore
              }
              return { range: r, sel: s };
            };

            const isCleanlyReplaced = () => {
              const now = readTextFromElement(el).trim();
              const hasNew = now.includes(newTrimmed);
              const stillHasOld = Boolean(oldBodyText && oldBodyText !== newTrimmed && now.includes(oldBodyText));
              return hasNew && !stillHasOld;
            };

            // Attempt 1: Atomic ClipboardEvent('paste') over the active Selection range (keeps Zalo internal state synced)
            let ok = false;
            if (typeof ownerWin.DataTransfer === 'function' && typeof ownerWin.ClipboardEvent === 'function') {
              try {
                selectAfterMentionOrAll();
                const dt = new ownerWin.DataTransfer();
                dt.setData('text/plain', textToInsert);
                el.dispatchEvent(
                  new ownerWin.ClipboardEvent('paste', {
                    clipboardData: dt,
                    bubbles: true,
                    cancelable: true,
                  }),
                );
                ok = isCleanlyReplaced();
              } catch {
                ok = false;
              }
            }

            // Attempt 2: If paste appended or didn't replace, explicitly delete everything after topMention (or all) then insert
            if (!ok) {
              const { sel } = selectAfterMentionOrAll();
              if (typeof ownerDoc.execCommand === 'function') {
                try {
                  ownerDoc.execCommand('delete', false, null);
                } catch {
                  // ignore
                }
              }
              // Hard-clear any leftover sibling nodes after topMention (or workRoot text)
              if (topMention && workRoot.contains(topMention)) {
                let sibling = topMention.nextSibling;
                while (sibling) {
                  const nextSib = sibling.nextSibling;
                  sibling.parentNode?.removeChild(sibling);
                  sibling = nextSib;
                }
                const caret = ownerDoc.createRange();
                caret.setStartAfter(topMention);
                caret.collapse(true);
                if (sel) {
                  sel.removeAllRanges();
                  sel.addRange(caret);
                }
              } else {
                workRoot.textContent = '';
                const caret = ownerDoc.createRange();
                caret.selectNodeContents(workRoot);
                caret.collapse(false);
                if (sel) {
                  sel.removeAllRanges();
                  sel.addRange(caret);
                }
              }

              // Insert fresh text via execCommand('insertText'), falling back to DOM textNode + InputEvent
              if (typeof ownerDoc.execCommand === 'function') {
                try {
                  ownerDoc.execCommand('insertText', false, textToInsert);
                  ok = isCleanlyReplaced();
                } catch {
                  ok = false;
                }
              }
              if (!ok) {
                if (topMention && workRoot.contains(topMention)) {
                  workRoot.appendChild(ownerDoc.createTextNode(textToInsert));
                } else {
                  workRoot.textContent = finalText;
                }
                try {
                  el.dispatchEvent(
                    new InputEvent('input', {
                      bubbles: true,
                      cancelable: true,
                      inputType: 'insertText',
                      data: textToInsert,
                    }),
                  );
                } catch {
                  el.dispatchEvent(new Event('input', { bubbles: true }));
                }
              }
            }
          }
          return true;
        }

        // On Telegram Web (web.telegram.org), inserting inside an <a> mention link turns the whole sentence blue
        // and leaves a ghost placeholder. Replace cleanly OUTSIDE any mention chip and fire InputEvent('input')!
        const isTelegramWeb = String(ownerWin?.location?.hostname || '').toLowerCase().includes('web.telegram.org');
        if (isTelegramWeb && ownerDoc && ownerWin) {
          el.focus?.();
          let lastMention =
            mentionNodes.length > 0 && workRoot.contains(mentionNodes[mentionNodes.length - 1])
              ? mentionNodes[mentionNodes.length - 1]
              : null;
          // Fallback for Telegram Web K/A: if firstElementChild is an <a> or <span> mention chip
          // (e.g. contains avatar <img>, href, data-peer-id/data-user-id, or starts with @), preserve it!
          if (!lastMention && workRoot.firstElementChild) {
            const first = workRoot.firstElementChild;
            const firstTxt = getCleanMentionLabel(first);
            if (
              (first.tagName === 'A' || first.tagName === 'SPAN') &&
              (first.querySelector?.('img, canvas, [class*="avatar"]') ||
                first.hasAttribute?.('href') ||
                firstTxt.startsWith('@'))
            ) {
              lastMention = first;
            }
          }
          let anchorNode =
            lastMention?.closest?.('[data-node-view-wrapper]') || lastMention;
          // Walk up through any inline <span>/<a> pill wrapper (e.g. Telegram ProseMirror mention pill with avatar)
          // so new text is appended OUTSIDE the blue pill, directly inside the <p>/<div> container!
          while (
            anchorNode &&
            anchorNode.parentNode &&
            anchorNode.parentNode !== workRoot &&
            (anchorNode.parentNode.tagName === 'SPAN' || anchorNode.parentNode.tagName === 'A')
          ) {
            anchorNode = anchorNode.parentNode;
          }
          if (anchorNode && workRoot.contains(anchorNode)) {
            const container = anchorNode.parentNode || workRoot;
            let sibling = anchorNode.nextSibling;
            while (sibling) {
              const nextSib = sibling.nextSibling;
              sibling.parentNode?.removeChild(sibling);
              sibling = nextSib;
            }
            // If ProseMirror wrapped lines in <p>, remove any extra trailing paragraphs after container
            if (container !== workRoot && container.parentNode === workRoot) {
              let extraBlock = container.nextSibling;
              while (extraBlock) {
                const nextBlock = extraBlock.nextSibling;
                extraBlock.parentNode?.removeChild(extraBlock);
                extraBlock = nextBlock;
              }
            }
            const mentionLabel = getCleanMentionLabel(anchorNode);
            let cleanAfter = textToInsert;
            if (mentionLabel) {
              const esc = mentionLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              cleanAfter = cleanAfter.replace(new RegExp(`^\\s*@?${esc}[,:]?\\s*`, 'i'), '');
            }
            cleanAfter = ` ${cleanAfter.replace(/^\s*,?\s*/, '').trim()}`;
            container.appendChild(ownerDoc.createTextNode(cleanAfter));
          } else {
            workRoot.textContent = finalText;
          }
          const range = ownerDoc.createRange();
          range.selectNodeContents(workRoot);
          range.collapse(false);
          const sel = ownerWin.getSelection?.();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
          }
          try {
            el.dispatchEvent(
              new ownerWin.InputEvent('input', {
                bubbles: true,
                cancelable: true,
                inputType: 'insertText',
                data: finalText,
              }),
            );
          } catch {
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
          return true;
        }

        const isRichFrameworkEditor = Boolean(
          el.getAttribute?.('data-lexical-editor') === 'true' ||
            el.getAttribute?.('data-slate-editor') === 'true' ||
            el.closest?.('[data-lexical-editor="true"], [data-slate-editor="true"]'),
        );

        const selectReplaceableRange = () => {
          el.focus?.();
          if (!ownerDoc || !ownerWin) return;
          const range = ownerDoc.createRange();
          const lastMention =
            mentionNodes.length > 0 && workRoot.contains(mentionNodes[mentionNodes.length - 1])
              ? mentionNodes[mentionNodes.length - 1]
              : null;
          const anchorMention = lastMention?.closest?.('[data-slate-void="true"]') || lastMention;

          // On Slate (Discord) / Lexical (Messenger), selecting exact Text node boundaries ensures
          // toSlateRange / Lexical selection sync recognizes the full range after @mention!
          let setExactTextRange = false;
          if (isRichFrameworkEditor && typeof ownerDoc.createTreeWalker === 'function') {
            const walker = ownerDoc.createTreeWalker(workRoot, 4 /* NodeFilter.SHOW_TEXT */);
            const targetTextNodes = [];
            let tn;
            while ((tn = walker.nextNode())) {
              if (!tn.nodeValue || !tn.nodeValue.replace(/[\u200B\uFEFF]/g, '')) continue;
              if (anchorMention) {
                if (anchorMention.contains(tn)) continue;
                const pos = anchorMention.compareDocumentPosition(tn);
                if (!(pos & 4 /* DOCUMENT_POSITION_FOLLOWING */)) continue;
              }
              targetTextNodes.push(tn);
            }
            if (targetTextNodes.length > 0) {
              const firstTn = targetTextNodes[0];
              const lastTn = targetTextNodes[targetTextNodes.length - 1];
              range.setStart(firstTn, 0);
              range.setEnd(lastTn, lastTn.nodeValue.length);
              setExactTextRange = true;
            }
          }

          if (!setExactTextRange) {
            if (anchorMention && workRoot.contains(anchorMention)) {
              range.setStartAfter(anchorMention);
              range.setEnd(workRoot, workRoot.childNodes.length);
            } else {
              range.selectNodeContents(workRoot);
            }
          }

          const sel = ownerWin.getSelection?.();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
          }
          try {
            ownerDoc.dispatchEvent(new Event('selectionchange'));
          } catch {
            // ignore
          }
        };

        let insertedViaEditor = false;
        if (ownerDoc && ownerWin) {
          // 1a. On Slate (Discord) / Lexical (Messenger), first delete the selected old text via
          //     beforeinput('deleteContentBackward') so the editor's internal model clears it synchronously,
          //     then dispatch ClipboardEvent('paste') so the inserted text remains 100% editable/deletable!
          if (isRichFrameworkEditor && typeof ownerWin.DataTransfer === 'function' && typeof ownerWin.ClipboardEvent === 'function') {
            try {
              selectReplaceableRange();
              try {
                el.dispatchEvent(
                  new ownerWin.InputEvent('beforeinput', {
                    bubbles: true,
                    cancelable: true,
                    inputType: 'deleteContentBackward',
                  }),
                );
              } catch {
                // ignore
              }
              const dt = new ownerWin.DataTransfer();
              dt.setData('text/plain', textToInsert);
              const pasteEvt = new ownerWin.ClipboardEvent('paste', {
                clipboardData: dt,
                bubbles: true,
                cancelable: true,
              });
              el.dispatchEvent(pasteEvt);
              insertedViaEditor = true;
            } catch {
              insertedViaEditor = false;
            }
          }

          // 1b. Native execCommand('delete') + execCommand('insertText') for Gmail, Zalo, Telegram, etc.
          if (!insertedViaEditor && typeof ownerDoc.execCommand === 'function') {
            try {
              selectReplaceableRange();
              ownerDoc.execCommand('delete', false, null);
              insertedViaEditor = Boolean(ownerDoc.execCommand('insertText', false, textToInsert));
              // Verify text actually updated on Zalo #richInput (plaintext-only)
              if (insertedViaEditor && el.id === 'richInput') {
                const afterText = readTextFromElement(el).trim();
                if (!afterText.includes(textToInsert.trim())) {
                  insertedViaEditor = false;
                }
              }
            } catch {
              insertedViaEditor = false;
            }
          }
        }

        // 2. Fallback ONLY for plain contenteditable / Zalo #richInput / JSDOM (never wipe Slate/Lexical DOM tree directly!)
        if (!insertedViaEditor && !isRichFrameworkEditor) {
          el.focus?.();
          if (mentionNodes.length > 0) {
            const lastMention = mentionNodes[mentionNodes.length - 1];
            let sibling = lastMention.nextSibling;
            while (sibling) {
              const nextSib = sibling.nextSibling;
              sibling.parentNode?.removeChild(sibling);
              sibling = nextSib;
            }
            lastMention.parentNode?.appendChild(ownerDoc.createTextNode(textToInsert));
          } else if (el.id === 'richInput') {
            const lineEl = el.querySelector?.('#input_line_0') || el;
            lineEl.textContent = finalText;
          } else {
            el.textContent = finalText;
          }
          try {
            el.dispatchEvent(
              new InputEvent('input', {
                bubbles: true,
                cancelable: true,
                inputType: 'insertText',
                data: textToInsert,
              }),
            );
          } catch {
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  function restoreMasks(text, maskMap) {
    if (!text || !maskMap || maskMap.size === 0) return text;
    let out = text;
    for (const [token, orig] of maskMap.entries()) {
      out = out.split(token).join(orig);
    }
    return out;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function defaultSendMessage(payload) {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve({
              ok: false,
              error: {
                status: 504,
                code: 'TIMEOUT',
                message: 'Yêu cầu quá thời gian chờ. Vui lòng thử lại hoặc F5 trang web.',
              },
            });
          }
        }, 16000);
        try {
          chrome.runtime.sendMessage({ type: 'LC_WRITING_ASSIST', payload }, (resp) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            const lastErr = chrome.runtime?.lastError?.message || '';
            if (lastErr) {
              const isInvalidated = /invalidated/i.test(lastErr);
              resolve({
                ok: false,
                error: {
                  status: 500,
                  code: isInvalidated ? 'CONTEXT_INVALIDATED' : 'NETWORK_ERROR',
                  message: isInvalidated
                    ? 'Extension vừa được cập nhật — vui lòng nhấn F5 tải lại trang này rồi thử lại.'
                    : `Không kết nối được Extension (${lastErr}).`,
                },
              });
              return;
            }
            resolve(
              resp || {
                ok: false,
                error: { status: 500, code: 'NETWORK_ERROR', message: 'Không nhận được phản hồi từ Extension Service Worker.' },
              },
            );
          });
        } catch (err) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            const msg = String(err?.message || err || '');
            const isInvalidated = /invalidated/i.test(msg);
            resolve({
              ok: false,
              error: {
                status: 500,
                code: isInvalidated ? 'CONTEXT_INVALIDATED' : 'NETWORK_ERROR',
                message: isInvalidated
                  ? 'Extension vừa được cập nhật — vui lòng nhấn F5 tải lại trang này rồi thử lại.'
                  : 'Không thể gửi yêu cầu tới Extension. Vui lòng F5 tải lại trang.',
              },
            });
          }
        }
      } else {
        resolve({
          ok: false,
          error: { status: 500, code: 'NETWORK_ERROR', message: 'Chrome runtime không khả dụng.' },
        });
      }
    });
  }

  function defaultGetStorage() {
    return new Promise((resolve) => {
      if (typeof chrome !== 'undefined' && chrome.storage?.local) {
        try {
          chrome.storage.local.get(['prefs', 'lc_target_lang', 'lc_default_tone', 'lc_read_context'], (items) => {
            if (chrome.runtime?.lastError) {
              resolve({ target_lang: '', default_tone: 'fix_only', read_context: true });
              return;
            }
            const prefs = items?.prefs || {};
            const readCtx =
              typeof prefs.read_context === 'boolean'
                ? prefs.read_context
                : items?.lc_read_context !== false;
            resolve({
              target_lang: items?.lc_target_lang || prefs.writing_target_lang || '',
              default_tone: prefs.default_tone || items?.lc_default_tone || 'fix_only',
              read_context: readCtx,
            });
          });
        } catch {
          resolve({ target_lang: '', default_tone: 'fix_only', read_context: true });
        }
      } else {
        resolve({ target_lang: '', default_tone: 'fix_only', read_context: true });
      }
    });
  }

  function createCopilotController(opts = {}) {
    const doc = opts.doc || document;
    const win = opts.win || window;
    const hostname = opts.hostname || win?.location?.hostname || '';
    const sendMessage = opts.sendMessage || defaultSendMessage;
    const getStorage = opts.getStorage || defaultGetStorage;

    let hostEl = null;
    let shadow = null;
    let activeTarget = null;
    let isOpen = false;
    let selectedLang = '';
    let selectedTone = '';
    let popupDefaultTone = 'fix_only';
    let readContext = true;
    let loading = false;
    let lastResult = null;
    let lastError = null;
    let validationMsg = '';
    let piiPrompt = null;
    let draftChangedWarning = false;
    let submittedDraft = null;
    let requestSeq = 0;

    function positionHost() {
      if (!hostEl || !win) return;
      const vw = win.innerWidth || 1024;
      const vh = win.innerHeight || 768;
      const margin = 8;

      if (activeTarget && typeof activeTarget.getBoundingClientRect === 'function') {
        const rect = activeTarget.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const panelW = Math.min(420, vw - margin * 2);
          const left = Math.max(margin, Math.min(rect.right - panelW, vw - panelW - margin));
          const spaceAbove = rect.top - margin;
          hostEl.style.left = `${Math.round(left)}px`;
          hostEl.style.right = 'auto';
          if (spaceAbove >= 240) {
            hostEl.style.bottom = `${Math.max(margin, Math.round(vh - rect.top + 8))}px`;
            hostEl.style.top = 'auto';
          } else {
            hostEl.style.top = `${Math.min(vh - 200, Math.round(rect.bottom + 8))}px`;
            hostEl.style.bottom = 'auto';
          }
          return;
        }
      }
      hostEl.style.left = 'auto';
      hostEl.style.top = 'auto';
      hostEl.style.right = `${margin}px`;
      hostEl.style.bottom = `${margin}px`;
    }

    function ensureShadowHost() {
      if (hostEl && shadow) return;
      hostEl = doc.createElement('div');
      hostEl.id = 'linguachat-copilot-host';
      hostEl.style.position = 'fixed';
      hostEl.style.zIndex = '2147483647';
      shadow = hostEl.attachShadow({ mode: 'open' });
      doc.body.appendChild(hostEl);
      win?.addEventListener?.('resize', positionHost);
      win?.addEventListener?.('scroll', positionHost, true);
    }

    function close() {
      isOpen = false;
      piiPrompt = null;
      validationMsg = '';
      draftChangedWarning = false;
      render();
      activeTarget?.focus?.();
    }

    function onTargetInput() {
      if (submittedDraft !== null && readTextFromElement(activeTarget) !== submittedDraft) {
        if (loading || lastResult) {
          draftChangedWarning = true;
          render();
        }
      }
    }

    async function openForElement(el) {
      if (activeTarget && activeTarget !== el) {
        activeTarget.removeEventListener('input', onTargetInput);
      }
      activeTarget = el;
      activeTarget?.addEventListener('input', onTargetInput);

      ensureShadowHost();
      positionHost();
      isOpen = true;
      lastError = null;
      validationMsg = '';
      draftChangedWarning = false;
      render();

      const prefs = await getStorage();
      popupDefaultTone = prefs.default_tone || 'fix_only';
      if (!selectedLang && prefs.target_lang) selectedLang = prefs.target_lang;
      if (typeof prefs.read_context === 'boolean') readContext = prefs.read_context;
      render();
    }

    function resolveLiveTarget() {
      if (activeTarget && doc.contains?.(activeTarget) && readTextFromElement(activeTarget).trim()) {
        return activeTarget;
      }
      // Fallback re-query for Zalo Web (#richInput) or detached React composer nodes
      if (String(hostname).toLowerCase().includes('zalo.me')) {
        const zaloBox = doc.querySelector?.('#richInput, #chat-input-content-id [contenteditable], [contenteditable="plaintext-only"]');
        if (zaloBox) {
          activeTarget = zaloBox;
          return zaloBox;
        }
      }
      return activeTarget;
    }

    async function runAnalyze(confirmedMasks = null) {
      const target = resolveLiveTarget();
      const currentDraft = readTextFromElement(target);
      const { mentionPrefix, bodyText } = extractDraftWithoutLeadingMentions(target);
      const effectiveMentionPrefix = mentionPrefix && bodyText ? mentionPrefix : '';
      const trimmed = (effectiveMentionPrefix ? bodyText : currentDraft).trim();
      if (!trimmed) {
        validationMsg = 'Vui lòng nhập câu nháp (1–5.000 ký tự) trước khi chuốt câu.';
        render();
        return;
      }
      if (!selectedLang || !['en', 'vi', 'ja'].includes(selectedLang)) {
        validationMsg = 'Vui lòng chọn ngôn ngữ đích (EN / VI / JA) trước khi gửi.';
        render();
        return;
      }

      if (confirmedMasks === null) {
        const spans = detectUncertainPasswordSpans(trimmed);
        if (spans.length > 0) {
          piiPrompt = { spans, maskValue: spans.map((s) => s.value).join(', ') };
          validationMsg = '';
          lastError = null;
          render();
          return;
        }
      }

      validationMsg = '';
      lastError = null;
      piiPrompt = null;
      draftChangedWarning = false;

      const maskMap = new Map();
      let payloadText = trimmed;
      if (Array.isArray(confirmedMasks)) {
        confirmedMasks.forEach((rawVal, idx) => {
          const cleanVal = rawVal.trim();
          if (cleanVal && payloadText.includes(cleanVal)) {
            const token = `[REDACTED_SECRET_USER_${idx + 1}]`;
            maskMap.set(token, cleanVal);
            payloadText = payloadText.split(cleanVal).join(token);
          }
        });
      }

      const effectiveTone = resolveEffectiveTone(selectedTone, popupDefaultTone);
      const recentMessages = extractContextForPage(hostname, doc, win, readContext);
      const seq = ++requestSeq;
      submittedDraft = currentDraft;
      loading = true;
      render();

      let resp;
      try {
        resp = await sendMessage({
          text: payloadText,
          target_lang: selectedLang,
          tone: effectiveTone,
          recent_messages: recentMessages,
        });
      } catch (err) {
        resp = {
          ok: false,
          error: {
            message: err?.message || 'Lỗi gửi yêu cầu tới Extension. Vui lòng F5 tải lại trang rồi thử lại.',
          },
        };
      }

      if (seq !== requestSeq) return;
      loading = false;

      if (!resp?.ok) {
        lastError = resp?.error || { message: 'Lỗi không xác định. Câu nháp của bạn vẫn được giữ nguyên.' };
        render();
        return;
      }

      const data = resp.data;
      const formatWithMention = (rawOut) => {
        const unmasked = restoreMasks(rawOut, maskMap);
        if (effectiveMentionPrefix) {
          const clean = unmasked.trim();
          return clean.toLowerCase().startsWith(effectiveMentionPrefix.toLowerCase())
            ? clean
            : `${effectiveMentionPrefix} ${clean}`;
        }
        return preserveUserMentions(trimmed, unmasked);
      };
      lastResult = {
        ...data,
        corrected_text: formatWithMention(data.corrected_text),
        back_translation: data.back_translation ? restoreMasks(data.back_translation, maskMap) : null,
        variants: data.variants
          ? Object.fromEntries(Object.entries(data.variants).map(([k, v]) => [k, formatWithMention(v)]))
          : {},
      };

      if (readTextFromElement(activeTarget) !== submittedDraft) {
        draftChangedWarning = true;
      }
      render();
    }

    function render() {
      if (!shadow) return;
      if (!isOpen) {
        shadow.innerHTML = '';
        return;
      }

      const effectiveTone = resolveEffectiveTone(selectedTone, popupDefaultTone);
      const variantsHtml = lastResult?.variants
        ? Object.entries(lastResult.variants)
            .map(
              ([k, v], i) => `
                <div class="variant">
                  <span><b>#${i + 1}</b> ${escapeHtml(v)}</span>
                  <button type="button" class="btn-variant" data-action="apply-variant" data-variant="${escapeHtml(k)}">Dùng</button>
                </div>
              `,
            )
            .join('')
        : '';

      const editsHtml =
        Array.isArray(lastResult?.edits) && lastResult.edits.length > 0
          ? `<div class="section-title">Giải thích (${lastResult.edits.length})</div>` +
            lastResult.edits
              .map(
                (ed) =>
                  `<div class="edit-item"><s>${escapeHtml(ed.from)}</s> → <b>${escapeHtml(ed.to)}</b><div class="reason">${escapeHtml(ed.reason)}</div></div>`,
              )
              .join('')
          : '';

      shadow.innerHTML = `
        <style>
          * { box-sizing: border-box; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
          .panel { width: min(420px, calc(100vw - 16px)); max-width: calc(100vw - 16px); max-height: min(72vh, calc(100vh - 80px)); overflow-y: auto; background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 14px; box-shadow: 0 20px 40px rgba(15,23,42,0.18); padding: 12px; font-size: 12px; }
          .header { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; margin-bottom: 10px; }
          .title { font-weight: 700; font-size: 13px; display: flex; align-items: center; gap: 6px; }
          .badge-fb { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; border-radius: 999px; font-size: 10px; font-weight: 700; padding: 2px 7px; }
          .row { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
          .chip { border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; border-radius: 8px; padding: 4px 8px; font-size: 11px; cursor: pointer; font-weight: 600; }
          .chip.active { background: #2563eb; color: #fff; border-color: #2563eb; }
          .btn { border: none; border-radius: 8px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
          .btn-primary { background: #2563eb; color: #fff; }
          .btn-apply { background: #059669; color: #fff; }
          .btn-amber { background: #d97706; color: #fff; }
          .btn-ghost { background: transparent; color: #64748b; }
          .btn-variant { flex-shrink: 0; border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; border-radius: 7px; padding: 5px 11px; font-size: 11px; font-weight: 600; cursor: pointer; transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease; }
          .btn-variant:hover { background: #eff6ff; border-color: #2563eb; color: #2563eb; }
          .btn-variant:active { background: #dbeafe; }
          .alert { padding: 8px 10px; border-radius: 8px; margin: 8px 0; font-size: 11px; }
          .alert-warn { background: #fffbeb; color: #92400e; border: 1px solid #fcd34d; }
          .alert-err { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
          .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; margin-top: 8px; }
          .section-title { font-size: 10px; text-transform: uppercase; font-weight: 700; color: #64748b; margin-top: 8px; margin-bottom: 4px; }
          .edit-item, .variant { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px 8px; margin-bottom: 4px; }
          .variant { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
          .reason { color: #475569; margin-top: 2px; }
        </style>
        <div class="panel" role="dialog" aria-label="Trợ lý soạn thảo AI LinguaChat" tabindex="-1">
          <div class="header">
            <div class="title">
              <span>✨ LinguaChat Copilot</span>
              ${lastResult?.source === 'fallback' ? '<span class="badge-fb">FALLBACK</span>' : ''}
            </div>
            <button type="button" class="btn btn-ghost" data-action="close" aria-label="Đóng">✕</button>
          </div>

          <div class="row">
            ${[
              ['en', 'EN'],
              ['vi', 'VI'],
              ['ja', 'JA'],
            ]
              .map(
                ([code, label]) =>
                  `<button type="button" class="chip ${selectedLang === code ? 'active' : ''}" data-lang="${code}">${label}</button>`,
              )
              .join('')}
          </div>

          <div class="row">
            ${[
              ['fix_only', 'Chỉ sửa lỗi'],
              ['professional', 'Chuyên nghiệp'],
              ['friendly', 'Thân thiện'],
              ['concise', 'Ngắn gọn'],
            ]
              .map(
                ([code, label]) =>
                  `<button type="button" class="chip ${effectiveTone === code ? 'active' : ''}" data-tone="${code}">${label}</button>`,
              )
              .join('')}
          </div>

          <div class="row" style="justify-content: space-between; align-items: center;">
            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:11px;">
              <input type="checkbox" data-action="toggle-context" ${readContext ? 'checked' : ''} />
              Đọc ngữ cảnh cuộc chat
            </label>
            <button type="button" class="btn btn-primary" data-action="analyze" ${loading ? 'disabled' : ''}>
              ${loading ? 'Đang phân tích...' : 'Phân tích'}
            </button>
          </div>

          <div aria-live="polite">
            ${validationMsg ? `<div class="alert alert-warn">${escapeHtml(validationMsg)}</div>` : ''}
            ${draftChangedWarning ? '<div class="alert alert-warn">⚠️ Câu nháp đã thay đổi — kết quả cũ không tự động ghi đè.</div>' : ''}
            ${
              piiPrompt
                ? `<div class="alert alert-err">
                    <div><b>🔒 Phát hiện dấu hiệu mật khẩu chưa rõ ranh giới</b></div>
                    <input type="text" data-input="pii-mask" value="${escapeHtml(piiPrompt.maskValue)}" style="width:100%;margin:6px 0;padding:4px 6px;" />
                    <div class="row" style="justify-content:flex-end;margin:0;">
                      <button type="button" class="btn btn-ghost" data-action="cancel-pii">Hủy, không gửi</button>
                      <button type="button" class="btn btn-primary" data-action="confirm-pii">Che và tiếp tục</button>
                    </div>
                  </div>`
                : ''
            }
            ${
              lastError
                ? `<div class="alert alert-err">${escapeHtml(lastError.message)} <button type="button" class="btn btn-ghost" data-action="analyze">Thử lại</button></div>`
                : ''
            }
          </div>

          ${
            lastResult && !loading
              ? `
                ${
                  lastResult.source === 'fallback'
                    ? '<div class="alert alert-warn" style="display:flex;justify-content:space-between;align-items:center;"><span>Chế độ dự phòng không phí</span><button type="button" class="btn btn-amber" data-action="retry-ai">Thử lại với AI</button></div>'
                    : ''
                }
                <div class="box">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                    <span class="section-title" style="margin:0;">Câu gợi ý chính</span>
                    <button type="button" class="btn btn-apply" data-action="apply-main">Áp dụng</button>
                  </div>
                  <div style="font-weight:600;line-height:1.45;">${escapeHtml(lastResult.corrected_text)}</div>
                  ${
                    lastResult.back_translation
                      ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;color:#475569;">Dịch ngược: ${escapeHtml(lastResult.back_translation)}</div>`
                      : ''
                  }
                </div>
                ${editsHtml}
                ${variantsHtml ? `<div class="section-title">Phương án thay thế</div>${variantsHtml}` : ''}
              `
              : ''
          }
        </div>
      `;

      // Bind events inside Shadow DOM
      const panel = shadow.querySelector('.panel');
      panel?.addEventListener('mousedown', (e) => {
        const tag = e.target?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && tag !== 'LABEL') {
          e.preventDefault();
        }
      });
      panel?.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        }
      });

      shadow.querySelector('[data-action="close"]')?.addEventListener('click', close);
      shadow.querySelectorAll('[data-lang]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextLang = btn.getAttribute('data-lang');
          if (nextLang !== selectedLang) {
            selectedLang = nextLang;
            lastResult = null;
            validationMsg = '';
            render();
          }
        });
      });
      shadow.querySelectorAll('[data-tone]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedTone = btn.getAttribute('data-tone');
          render();
        });
      });
      shadow.querySelector('[data-action="toggle-context"]')?.addEventListener('change', (e) => {
        readContext = Boolean(e.target.checked);
      });
      shadow.querySelector('[data-action="analyze"]')?.addEventListener('click', () => runAnalyze(null));
      shadow.querySelector('[data-action="retry-ai"]')?.addEventListener('click', () => runAnalyze(null));
      shadow.querySelector('[data-action="cancel-pii"]')?.addEventListener('click', () => {
        piiPrompt = null;
        render();
      });
      shadow.querySelector('[data-action="confirm-pii"]')?.addEventListener('click', () => {
        const inputVal = shadow.querySelector('[data-input="pii-mask"]')?.value || '';
        const vals = inputVal
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        runAnalyze(vals);
      });
      const applyMainBtn = shadow.querySelector('[data-action="apply-main"]');
      applyMainBtn?.addEventListener('mousedown', (e) => e.preventDefault());
      applyMainBtn?.addEventListener('click', () => {
        if (lastResult?.corrected_text) {
          applyTextToElement(resolveLiveTarget(), lastResult.corrected_text);
          close();
        }
      });
      shadow.querySelectorAll('[data-action="apply-variant"]').forEach((btn) => {
        btn.addEventListener('mousedown', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
          const key = btn.getAttribute('data-variant');
          const textVal = lastResult?.variants?.[key];
          if (textVal) {
            applyTextToElement(resolveLiveTarget(), textVal);
            close();
          }
        });
      });
    }

    return {
      openForElement,
      close,
      getShadowRoot: () => shadow,
    };
  }

  // Auto-bootstrap only in real browser pages (skip on LinguaChat Web App & unit tests)
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof chrome !== 'undefined' && chrome.runtime?.id) {
    if (!isLinguaChatWebApp(window.location.href)) {
      const controller = createCopilotController();
      const allowFloatingIcon = isSupportedFloatingIconHost(window.location?.hostname);
      let floatingBtn = null;
      let lastFocusedEditable = null;
      let resizeObserver = null;

      function isEditableNode(el) {
        if (!el || el.nodeType !== 1) return false;
        if (el.tagName === 'TEXTAREA') return !el.disabled && !el.readOnly;
        if (el.tagName === 'INPUT') {
          const t = (el.type || 'text').toLowerCase();
          return ['text', 'search', 'email', 'url'].includes(t) && !el.disabled && !el.readOnly;
        }
        const ce = el.getAttribute?.('contenteditable');
        if (el.isContentEditable || (ce !== null && ce !== 'false')) return true;
        if (el.getAttribute?.('role') === 'textbox' || el.id === 'richInput') return true;
        return false;
      }

      function findEditableTarget(node) {
        if (!node) return null;
        const el = node.nodeType === 1 ? node : node.parentElement;
        if (!el) return null;
        // On Zalo Web, prefer the top-level #richInput container instead of inner #input_line_0
        const zaloRoot = el.closest?.('#richInput');
        if (zaloRoot) return zaloRoot;
        if (isEditableNode(el)) return el;
        const closest = el.closest?.('textarea, input, [contenteditable]:not([contenteditable="false"]), [role="textbox"]');
        return isEditableNode(closest) ? closest : null;
      }

      function detectDarkTheme(el) {
        try {
          const host = String(window.location?.hostname || '').toLowerCase();
          if (host.includes('discord.com')) {
            return !document.documentElement?.classList?.contains('theme-light');
          }
          let cur = el;
          while (cur && cur.nodeType === 1) {
            const bg = window.getComputedStyle(cur).backgroundColor;
            const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
            if (m) {
              const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
              if (alpha > 0.15) {
                const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
                return lum < 128;
              }
            }
            cur = cur.parentElement;
          }
          return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
        } catch {
          return false;
        }
      }

      function applyButtonTheme(btn, isDark) {
        if (!btn) return;
        btn.dataset.lcDark = isDark ? '1' : '0';
        btn.style.background = 'transparent';
        btn.style.border = 'none';
        btn.style.boxShadow = 'none';
        btn.style.color = isDark ? '#ffffff' : '#2f3a29';
      }

      function ensureFloatingBtn() {
        if (floatingBtn) return floatingBtn;
        floatingBtn = document.createElement('button');
        floatingBtn.type = 'button';
        floatingBtn.title = 'LinguaChat — Chuốt câu (Ctrl+Shift+G)';
        floatingBtn.setAttribute('aria-label', 'Mở LinguaChat Writing Copilot (Ctrl+Shift+G)');
        floatingBtn.innerHTML =
          '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
          '<path d="M11.5 2L13.8 8.2L20 10.5L13.8 12.8L11.5 19L9.2 12.8L3 10.5L9.2 8.2L11.5 2Z"/>' +
          '<path d="M19.2 2.5L20.1 5.1L22.7 6L20.1 6.9L19.2 9.5L18.3 6.9L15.7 6L18.3 5.1L19.2 2.5Z"/>' +
          '</svg>';
        Object.assign(floatingBtn.style, {
          position: 'fixed',
          top: '-9999px',
          left: '-9999px',
          zIndex: '2147483646',
          width: '30px',
          height: '30px',
          padding: '0',
          border: 'none',
          background: 'transparent',
          boxShadow: 'none',
          borderRadius: '999px',
          cursor: 'pointer',
          opacity: '0.85',
          display: 'none',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'opacity 0.15s ease, color 0.15s ease, background-color 0.15s ease',
        });
        floatingBtn.addEventListener('mouseenter', () => {
          const isDark = floatingBtn.dataset.lcDark === '1';
          floatingBtn.style.opacity = '1';
          floatingBtn.style.background = isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.06)';
          floatingBtn.style.color = isDark ? '#60a5fa' : '#2563eb';
        });
        floatingBtn.addEventListener('mouseleave', () => {
          const isDark = floatingBtn.dataset.lcDark === '1';
          floatingBtn.style.opacity = '0.85';
          floatingBtn.style.background = 'transparent';
          floatingBtn.style.color = isDark ? '#ffffff' : '#2f3a29';
        });
        // Prevent mousedown from stealing focus from contenteditable (Messenger/Telegram/Zalo)
        floatingBtn.addEventListener('mousedown', (e) => e.preventDefault());
        floatingBtn.addEventListener('click', () => {
          if (lastFocusedEditable) controller.openForElement(lastFocusedEditable);
        });
        document.body.appendChild(floatingBtn);
        return floatingBtn;
      }

      function positionFloatingBtn() {
        if (!floatingBtn || !lastFocusedEditable || !document.contains(lastFocusedEditable)) {
          if (floatingBtn) floatingBtn.style.display = 'none';
          return;
        }
        const rect = lastFocusedEditable.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 12) {
          floatingBtn.style.display = 'none';
          return;
        }

        const vw = window.innerWidth || 1024;
        const vh = window.innerHeight || 768;
        const btnSize = 28;

        // Match webpage light/dark theme dynamically (transparent icon-only)
        applyButtonTheme(floatingBtn, detectDarkTheme(lastFocusedEditable));

        // Align horizontally inside the chat input bar alongside native action icons
        const top = Math.max(4, Math.min(rect.top + (rect.height - btnSize) / 2, vh - btnSize - 4));
        const left = Math.max(4, Math.min(rect.right - btnSize - 4, vw - btnSize - 4));

        floatingBtn.style.display = 'inline-flex';
        floatingBtn.style.top = `${Math.round(top)}px`;
        floatingBtn.style.left = `${Math.round(left)}px`;
      }

      function attachToEditable(editable) {
        if (!editable) return;
        lastFocusedEditable = editable;
        // Only render the floating ✨ icon on supported project sites (Messenger, Zalo, Telegram, Gmail, Discord)
        if (!allowFloatingIcon) return;
        ensureFloatingBtn();
        positionFloatingBtn();

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver?.disconnect();
          resizeObserver = new ResizeObserver(positionFloatingBtn);
          resizeObserver.observe(editable);
        }
      }

      document.addEventListener('focusin', (e) => {
        const editable = findEditableTarget(e.target);
        if (editable) attachToEditable(editable);
      });

      document.addEventListener('click', (e) => {
        if (e.target === floatingBtn) return;
        const editable = findEditableTarget(e.target);
        if (editable) attachToEditable(editable);
      });

      if (allowFloatingIcon) {
        window.addEventListener('resize', positionFloatingBtn);
        window.addEventListener('scroll', positionFloatingBtn, true);
      }

      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'g') {
          if (isLinguaChatWebApp(window.location.href)) return;
          const target = findEditableTarget(document.activeElement) || lastFocusedEditable;
          if (target) {
            e.preventDefault();
            controller.openForElement(target);
          }
        }
      });
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      isSupportedFloatingIconHost,
      isLinguaChatWebApp,
      resolveEffectiveTone,
      detectUncertainPasswordSpans,
      extractContextForPage,
      readTextFromElement,
      applyTextToElement,
      createCopilotController,
    };
  }
})();
