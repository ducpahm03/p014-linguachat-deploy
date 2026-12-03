// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { handleWritingAssistMessage, normalizeBackendError } from '../background.js';
import {
  isSupportedFloatingIconHost,
  extractContextForPage,
  resolveEffectiveTone,
  isSupportedFloatingIconHost,
  isLinguaChatWebApp,
  isSupportedFloatingIconHost,
  applyTextToElement,
  detectUncertainPasswordSpans,
  createCopilotController,
} from '../content.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT_DIR = path.resolve(__dirname, '..');

describe('Chrome Extension Manifest V3 (T021 — US3, FR-004..FR-012, SC-004)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('manifest.json is valid MV3 with storage, host_permissions for 4 platforms + backend, background & content scripts', () => {
    const raw = fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8');
    const manifest = JSON.parse(raw);

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toContain('storage');
    expect(manifest.background?.service_worker).toBe('background.js');
    expect(manifest.action?.default_popup).toBe('popup.html');

    const hosts = manifest.host_permissions || [];
    expect(hosts.some((h) => h.includes('messenger.com'))).toBe(true);
    expect(hosts.some((h) => h.includes('chat.zalo.me'))).toBe(true);
    expect(hosts.some((h) => h.includes('web.telegram.org'))).toBe(true);
    expect(hosts.some((h) => h.includes('mail.google.com'))).toBe(true);
  });

  it('extracts up to 6 messages (max 400 chars each) for Messenger, Zalo Web, Telegram Web, Gmail (thread-only), and Selection fallback', () => {
    // 1. Messenger (8 messages -> capped at 6, long message truncated to 400)
    const longMsg = 'A'.repeat(450);
    document.body.innerHTML = `
      <div role="main">
        ${Array.from({ length: 7 }, (_, i) => `<div data-scope="messages_table"><div dir="auto">Msg ${i + 1}</div></div>`).join('')}
        <div data-scope="messages_table"><div dir="auto">${longMsg}</div></div>
      </div>
    `;
    const messengerCtx = extractContextForPage('www.messenger.com', document, window, true);
    expect(messengerCtx).toHaveLength(6);
    expect(messengerCtx[5].length).toBeLessThanOrEqual(400);

    // 2. Zalo Web
    document.body.innerHTML = `
      <div id="messageViewContainer">
        <div class="text">Zalo msg 1</div>
        <div class="text">Zalo msg 2</div>
      </div>
    `;
    const zaloCtx = extractContextForPage('chat.zalo.me', document, window, true);
    expect(zaloCtx).toEqual(['Zalo msg 1', 'Zalo msg 2']);

    // 3. Telegram Web
    document.body.innerHTML = `
      <div class="messages-container">
        <div class="text-content">Telegram msg 1</div>
        <div class="text-content">Telegram msg 2</div>
      </div>
    `;
    const tgCtx = extractContextForPage('web.telegram.org', document, window, true);
    expect(tgCtx).toEqual(['Telegram msg 1', 'Telegram msg 2']);

    // 4. Gmail — MUST read ONLY open thread messages, EXCLUDING inbox list & sidebar
    document.body.innerHTML = `
      <div class="inbox-list">
        <tr class="zA"><td class="y6">UNRELATED INBOX EMAIL 1</td></tr>
        <tr class="zA"><td class="y6">UNRELATED INBOX EMAIL 2</td></tr>
      </div>
      <aside class="sidebar">Sidebar noise</aside>
      <div role="main">
        <div class="adn">
          <div class="a3s">Thread email 1: Please check VF8 chassis</div>
          <div class="a3s">Thread email 2: Confirmed for 3 PM</div>
        </div>
        <div role="textbox" contenteditable="true" id="gmail-reply"></div>
      </div>
    `;
    const gmailCtx = extractContextForPage('mail.google.com', document, window, true);
    expect(gmailCtx).toEqual([
      'Thread email 1: Please check VF8 chassis',
      'Thread email 2: Confirmed for 3 PM',
    ]);
    expect(gmailCtx.join(' ')).not.toContain('UNRELATED INBOX EMAIL');
    expect(gmailCtx.join(' ')).not.toContain('Sidebar noise');

    // 5. Privacy toggle OFF -> returns [] even when messages exist
    const offCtx = extractContextForPage('mail.google.com', document, window, false);
    expect(offCtx).toEqual([]);

    // 6. Selection fallback on generic website
    document.body.innerHTML = '<p id="p1">Selected context snippet from external page</p>';
    const fakeWin = {
      getSelection: () => ({ toString: () => '  Selected context snippet from external page  ' }),
    };
    const selCtx = extractContextForPage('example.com', document, fakeWin, true);
    expect(selCtx).toEqual(['Selected context snippet from external page']);
  });

  it('enforces tone priority (Popover > Popup default_tone > fix_only) and skips Ctrl+Shift+G on LinguaChat Web App', () => {
    expect(resolveEffectiveTone('concise', 'professional')).toBe('concise');
    expect(resolveEffectiveTone('', 'professional')).toBe('professional');
    expect(resolveEffectiveTone(null, '')).toBe('fix_only');

    expect(isLinguaChatWebApp('http://localhost:5173/')).toBe(true);
    expect(isLinguaChatWebApp('https://app.linguachat.ai/chat')).toBe(true);
    expect(isLinguaChatWebApp('https://www.messenger.com/t/123')).toBe(false);
    expect(isLinguaChatWebApp('https://mail.google.com/mail/u/0/')).toBe(false);
  });

  it('SC-004 matrix: applies text accurately without auto-sending across 4 platforms x 2 turns (textarea/input & contenteditable)', () => {
    const platforms = [
      { host: 'www.messenger.com', type: 'contenteditable' },
      { host: 'chat.zalo.me', type: 'textarea' },
      { host: 'web.telegram.org', type: 'contenteditable' },
      { host: 'mail.google.com', type: 'contenteditable' },
    ];

    let applyCount = 0;
    for (const p of platforms) {
      for (let turn = 1; turn <= 2; turn++) {
        const submitSpy = vi.fn();
        const form = document.createElement('form');
        form.addEventListener('submit', submitSpy);

        let el;
        if (p.type === 'textarea') {
          el = document.createElement('textarea');
          el.value = `Draft ${p.host} turn ${turn}`;
        } else {
          el = document.createElement('div');
          el.setAttribute('contenteditable', 'true');
          el.textContent = `Draft ${p.host} turn ${turn}`;
        }

        const inputSpy = vi.fn();
        el.addEventListener('input', inputSpy);
        form.appendChild(el);
        document.body.appendChild(form);

        const nextText = `Polished ${p.host} turn ${turn}`;
        const ok = applyTextToElement(el, nextText);
        expect(ok).toBe(true);
        expect(p.type === 'textarea' ? el.value : el.textContent).toBe(nextText);
        expect(inputSpy).toHaveBeenCalled();
        expect(submitSpy).not.toHaveBeenCalled();
        applyCount++;
      }
    }
    expect(applyCount).toBeGreaterThanOrEqual(8);
  });

  it('renders Shadow DOM Popover, displays FALLBACK badge + Retry with AI, blocks uncertain password PII on decline, and preserves draft on 5+ error/mid-edit cases', async () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'Please check khung gầm VF8';
    document.body.appendChild(textarea);

    // 1. FALLBACK response -> shows FALLBACK badge and "Thử lại với AI"
    const sendMessage = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        data: {
          original_text: 'Please check khung gầm VF8',
          corrected_text: 'Please check chassis VF8.',
          source: 'fallback',
          back_translation: 'Vui lòng kiểm tra khung gầm VF8.',
          variants: {
            literal: 'Please check chassis VF8.',
            mt_assisted: 'Please inspect the VF8 chassis.',
          },
          edits: [{ from: 'khung gầm', to: 'chassis', type: 'glossary', reason: 'Glossary (dự phòng)' }],
          is_already_natural: false,
          glossary_applied: ['chassis'],
          repaired: false,
          latency_ms: 320,
        },
      });

    const controller = createCopilotController({
      doc: document,
      win: window,
      hostname: 'chat.zalo.me',
      sendMessage,
      getStorage: async () => ({ default_tone: 'fix_only', read_context: true }),
    });

    controller.openForElement(textarea);
    const shadow = controller.getShadowRoot();
    expect(shadow).toBeTruthy();

    // Select EN and click analyze
    shadow.querySelector('[data-lang="en"]').click();
    shadow.querySelector('[data-action="analyze"]').click();

    await new Promise((r) => setTimeout(r, 20));
    expect(shadow.textContent).toContain('FALLBACK');
    expect(shadow.querySelector('[data-action="retry-ai"]')).toBeTruthy();

    // 2. Uncertain password PII -> declines -> MUST NOT call sendMessage
    expect(detectUncertainPasswordSpans('pass là secret999 nhé').length).toBeGreaterThan(0);
    textarea.value = 'Mật khẩu của mình là pass là secret999 nhé';
    const callsBefore = sendMessage.mock.calls.length;
    shadow.querySelector('[data-action="analyze"]').click();
    await new Promise((r) => setTimeout(r, 10));
    expect(shadow.textContent).toContain('mật khẩu');
    shadow.querySelector('[data-action="cancel-pii"]').click();
    expect(sendMessage.mock.calls.length).toBe(callsBefore);

    // 3. >= 5 network error / mid-edit cases -> 0% draft loss
    const errorCodes = [
      { status: 401, code: 'UNAUTHORIZED', message: 'Phiên đăng nhập hết hạn.' },
      { status: 403, code: 'LOCKED', message: 'Tài khoản đã bị khóa.' },
      { status: 402, code: 'BUDGET_EXHAUSTED', message: 'Ngân sách AI đã đạt giới hạn.' },
      { status: 429, code: 'RATE_LIMIT', message: 'Quá 15 lượt/phút.' },
      { status: 503, code: 'AI_UNAVAILABLE', message: 'Dịch vụ AI tạm gián đoạn.' },
    ];

    for (const errCase of errorCodes) {
      const originalDraft = `Keep my draft intact ${errCase.status}`;
      textarea.value = originalDraft;
      sendMessage.mockResolvedValueOnce({ ok: false, error: errCase });
      shadow.querySelector('[data-action="analyze"]').click();
      await new Promise((r) => setTimeout(r, 10));
      expect(textarea.value).toBe(originalDraft);
      expect(shadow.textContent).toContain(errCase.message);
    }

    // 4. Mid-edit while request in flight -> warns & preserves new draft
    let resolvePending;
    textarea.value = 'Initial draft before edit';
    sendMessage.mockImplementationOnce(
      () => new Promise((resolve) => { resolvePending = resolve; }),
    );
    shadow.querySelector('[data-action="analyze"]').click();
    textarea.value = 'User edited draft mid-flight';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    resolvePending({
      ok: true,
      data: {
        original_text: 'Initial draft before edit',
        corrected_text: 'Stale AI output',
        source: 'llm',
        back_translation: null,
        variants: { v1: 'v1', v2: 'v2' },
        edits: [],
        is_already_natural: false,
        glossary_applied: [],
        repaired: false,
        latency_ms: 400,
      },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(textarea.value).toBe('User edited draft mid-flight');
    expect(shadow.textContent).toContain('Câu nháp đã thay đổi');
  });

  it('background.js attaches Bearer token, calls /api/v1/ai/writing-assist, and normalizes 401/402/403 LOCKED/429/503', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ corrected_text: 'Checked chassis.', source: 'llm' }),
    });

    const res = await handleWritingAssistMessage(
      { text: 'Check khung gầm', target_lang: 'en', tone: 'fix_only', recent_messages: [] },
      {
        fetchFn: mockFetch,
        getStorage: async () => ({ lc_token: 'jwt-ext-123', lc_backend_url: 'http://localhost:3000' }),
      },
    );

    expect(res.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/v1/ai/writing-assist',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer jwt-ext-123',
        }),
      }),
    );

    expect(normalizeBackendError(401, {}).code).toBe('UNAUTHORIZED');
    expect(normalizeBackendError(403, { code: 'LOCKED' }).code).toBe('LOCKED');
    expect(normalizeBackendError(402, { code: 'BUDGET_EXHAUSTED' }).code).toBe('BUDGET_EXHAUSTED');
    expect(normalizeBackendError(429, {}).code).toBe('RATE_LIMIT');
    expect(normalizeBackendError(503, {}).code).toBe('AI_UNAVAILABLE');
  });

  it('preserves @mention tags and interactive mention chips in contenteditable and textarea on Apply', () => {
    // 1. Plain textarea with @mention
    const ta = document.createElement('textarea');
    ta.value = '@John please check khung gầm VF8';
    document.body.appendChild(ta);
    applyTextToElement(ta, 'Please check the VF8 chassis.');
    expect(ta.value).toBe('@John Please check the VF8 chassis.');

    // 2. Messenger/Zalo/Telegram contenteditable with interactive mention node
    const ce = document.createElement('div');
    ce.setAttribute('contenteditable', 'true');
    ce.innerHTML = '<span data-lexical-mention="true" contenteditable="false">@Vũ japan</span> tao muốn ăn hotpot';
    document.body.appendChild(ce);
    applyTextToElement(ce, 'I would like to have hotpot.');
    expect(ce.querySelector('[data-lexical-mention="true"]')).toBeTruthy();
    expect(ce.textContent).toContain('@Vũ japan');
    expect(ce.textContent).toContain('I would like to have hotpot.');
    expect(ce.textContent).not.toContain('tao muốn ăn hotpot');
  });

  it('shows floating icon ONLY on supported project sites and hides it on all other websites', () => {
    expect(isSupportedFloatingIconHost('www.messenger.com')).toBe(true);
    expect(isSupportedFloatingIconHost('messenger.com')).toBe(true);
    expect(isSupportedFloatingIconHost('chat.zalo.me')).toBe(true);
    expect(isSupportedFloatingIconHost('web.telegram.org')).toBe(true);
    expect(isSupportedFloatingIconHost('mail.google.com')).toBe(true);
    expect(isSupportedFloatingIconHost('discord.com')).toBe(true);
    expect(isSupportedFloatingIconHost('www.facebook.com')).toBe(true);

    expect(isSupportedFloatingIconHost('www.google.com')).toBe(false);
    expect(isSupportedFloatingIconHost('github.com')).toBe(false);
    expect(isSupportedFloatingIconHost('www.reddit.com')).toBe(false);
    expect(isSupportedFloatingIconHost('www.youtube.com')).toBe(false);
    expect(isSupportedFloatingIconHost('localhost')).toBe(false);
    expect(isSupportedFloatingIconHost('')).toBe(false);
  });
});
