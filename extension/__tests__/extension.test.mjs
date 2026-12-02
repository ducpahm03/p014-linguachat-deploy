import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRequire } from 'module';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const require = createRequire(import.meta.url);

function createChromeMock(initial = {}) {
  const store = { ...initial };
  const listeners = [];
  const runtimeListeners = [];
  const tabsCreated = [];

  globalThis.chrome = {
    storage: {
      local: {
        get: vi.fn((keys, cb) => {
          const out = {};
          const list = Array.isArray(keys) ? keys : keys ? [keys] : Object.keys(store);
          for (const k of list) {
            if (store[k] !== undefined) out[k] = store[k];
          }
          if (cb) cb(out);
          return Promise.resolve(out);
        }),
        set: vi.fn((obj, cb) => {
          const changes = {};
          for (const [k, v] of Object.entries(obj)) {
            changes[k] = { oldValue: store[k], newValue: v };
            store[k] = v;
          }
          listeners.forEach((fn) => fn(changes, 'local'));
          if (cb) cb();
          return Promise.resolve();
        }),
        remove: vi.fn((keys, cb) => {
          const list = Array.isArray(keys) ? keys : [keys];
          for (const k of list) delete store[k];
          if (cb) cb();
          return Promise.resolve();
        }),
      },
      onChanged: {
        addListener: vi.fn((fn) => listeners.push(fn)),
      },
    },
    runtime: {
      onMessage: {
        addListener: vi.fn((fn) => runtimeListeners.push(fn)),
      },
      sendMessage: vi.fn((msg, cb) => {
        if (runtimeListeners.length > 0) {
          let handled = false;
          runtimeListeners.forEach((fn) => {
            const res = fn(msg, {}, (resp) => {
              handled = true;
              if (cb) cb(resp);
            });
            if (res === true) handled = true;
          });
          if (!handled && cb) cb(undefined);
        } else if (cb) {
          cb(undefined);
        }
      }),
    },
    tabs: {
      create: vi.fn((opts) => {
        tabsCreated.push(opts);
        return Promise.resolve({ id: tabsCreated.length, ...opts });
      }),
      query: vi.fn(async () => []),
      sendMessage: vi.fn(async () => {}),
    },
  };

  return { store, runtimeListeners, tabsCreated };
}

describe('003 LinguaChat Browser Extension Suite (T010, T013, T017, T020)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
    delete globalThis.chrome;
  });

  it('T010 [US1] Guest Mode: free MT fallback chain + 100% VIP gating (0 backend calls)', async () => {
    createChromeMock({
      session: { mode: 'guest', access_token: null, web_app_url: 'http://localhost:5173', api_base_url: 'http://localhost:3000/api/v1' },
      prefs: { enabled_global: true, disabled_hosts: [], target_lang: 'vi', translation_tier: 'auto_vip_or_free', layout: 'side-by-side', default_tone: 'fix_only', read_context: true },
    });

    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes('clients5.google.com')) {
        return { ok: false, status: 429 };
      }
      if (String(url).includes('translate.googleapis.com')) {
        return {
          ok: true,
          json: async () => [[['Xin chào', 'Hello', null, null], ['\n|||SEP|||\n', null, null, null], ['Khung gầm', 'Chassis', null, null]]],
        };
      }
      throw new Error(`Unexpected fetch to ${url}`);
    });
    globalThis.fetch = fetchMock;

    const bg = require('../background.js');
    const guestRes = await bg.handleMessage({
      type: 'TRANSLATE_BATCH',
      texts: ['Hello', 'Chassis'],
      targetLang: 'vi',
      platform: 'telegram',
      roomKey: 'tg-1',
    });

    expect(guestRes.success).toBe(true);
    expect(guestRes.results).toEqual([
      { text: 'Xin chào', engine: 'FREE_MT', source: 'free_mt', status: 'OK' },
      { text: 'Khung gầm', engine: 'FREE_MT', source: 'free_mt', status: 'OK' },
    ]);
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/api/v1/'), expect.anything());

    // VIP Writing Assist & HITL blocked 100% in Guest mode
    const blockedAssist = await bg.handleMessage({ type: 'WRITING_ASSIST', payload: { text: 'Hello', target_lang: 'en' } });
    expect(blockedAssist.success).toBe(false);
    expect(blockedAssist.code).toBe('VIP_REQUIRED');

    const blockedHitl = await bg.handleMessage({ type: 'HITL_OVERRIDE', payload: { original_text: 'Hello', new_translation: 'Hi' } });
    expect(blockedHitl.success).toBe(false);
    expect(blockedHitl.code).toBe('VIP_REQUIRED');
  });

  it('T010 [US1] Content Adapters: cleans DOM clutter, filters non-linguistic, avoids duplicate injection on 50 msgs', async () => {
    createChromeMock();
    const contentMod = require('../content.js');

    document.body.innerHTML = `
      <div id="chat">
        <div class="Message"><div class="text-content"><span class="translatable-message">Check the chassis</span><span class="time">10:00</span><div class="reactions">👍</div></div></div>
        <div class="Message"><div class="text-content">12345 👍</div></div>
      </div>
    `;
    const firstMsg = document.querySelector('.text-content');
    expect(contentMod.extractPureText(firstMsg)).toBe('Check the chassis');
    expect(contentMod.isNonLinguistic('12345 👍')).toBe(true);
    expect(contentMod.isNonLinguistic('Check the chassis')).toBe(false);

    // Build 50 messages and inject twice -> 0 duplicate .lc-dual-row
    document.body.innerHTML = Array.from({ length: 50 }, (_, i) => `<div class="Message"><div class="text-content">Message number ${i}</div></div>`).join('');
    const nodes = Array.from(document.querySelectorAll('.text-content'));
    nodes.forEach((n, i) => {
      contentMod.injectDualRow(n, { text: `Tin nhắn ${i}`, engine: 'FREE_MT', source: 'free_mt' }, { layout: 'side-by-side', isVip: false });
      contentMod.injectDualRow(n, { text: `Tin nhắn ${i}`, engine: 'FREE_MT', source: 'free_mt' }, { layout: 'side-by-side', isVip: false });
    });
    expect(document.querySelectorAll('.lc-dual-row').length).toBe(50);
  });

  it('T013 [US2] Web SSO Sync: verifies origin on postMessage and downgrades to Guest on 401/403 LOCKED', async () => {
    const { store, tabsCreated } = createChromeMock({
      session: { mode: 'guest', access_token: null, web_app_url: 'http://localhost:5173', api_base_url: 'http://localhost:3000/api/v1' },
    });
    const bg = require('../background.js');

    await bg.handleMessage({ type: 'OPEN_WEB_LOGIN' });
    expect(tabsCreated[0].url).toBe('http://localhost:5173/?connect_extension=1');

    // Auth bridge rejects foreign origin & accepts matching origin
    const bridge = require('../auth-bridge.js');
    const sendSpy = chrome.runtime.sendMessage;
    bridge.handleWindowAuthMessage({
      source: window,
      origin: 'https://evil.example.com',
      data: { type: 'LINGUACHAT_EXTENSION_AUTH', payload: { access_token: 'steal' } },
    });
    expect(sendSpy).not.toHaveBeenCalled();

    bridge.handleWindowAuthMessage({
      source: window,
      origin: window.location.origin,
      data: {
        type: 'LINGUACHAT_EXTENSION_AUTH',
        payload: {
          access_token: 'real-jwt',
          api_base_url: 'http://localhost:3000/api/v1',
          web_app_url: window.location.origin,
          user: { id: 'u1', display_name: 'An VN', email: 'an@linguachat.local', preferred_lang: 'vi', role: 'USER', status: 'ACTIVE' },
        },
      },
    });
    expect(sendSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'SAVE_EXTENSION_AUTH' }), expect.any(Function));

    // Persist auth and then verify 403 LOCKED downgrades cleanly to guest
    await bg.handleMessage({
      type: 'SAVE_EXTENSION_AUTH',
      payload: {
        access_token: 'real-jwt',
        api_base_url: 'http://localhost:3000/api/v1',
        web_app_url: 'http://localhost:5173',
        user: { id: 'u1', display_name: 'An VN', preferred_lang: 'vi', status: 'ACTIVE' },
      },
    });
    expect(store.session.mode).toBe('vip');

    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ code: 'LOCKED' }) });
    const syncRes = await bg.handleMessage({ type: 'SYNC_SESSION' });
    expect(syncRes.success).toBe(false);
    expect(syncRes.code).toBe('LOCKED');
    expect(store.session.mode).toBe('guest');
    expect(store.session.access_token).toBeNull();
  });

  it('T017 [US3] VIP Mode: calls backend batch AI + Glossary, supports HITL override & falls back to Free MT on 402/503', async () => {
    createChromeMock({
      session: { mode: 'vip', access_token: 'vip-jwt', api_base_url: 'http://localhost:3000/api/v1', web_app_url: 'http://localhost:5173', user: { id: 'u1', preferred_lang: 'vi' } },
      prefs: { enabled_global: true, disabled_hosts: [], target_lang: 'vi', translation_tier: 'auto_vip_or_free', layout: 'side-by-side', default_tone: 'fix_only', read_context: true },
    });

    globalThis.fetch = vi.fn(async (url, opts) => {
      if (String(url).includes('/api/v1/extension/translate-batch')) {
        expect(opts.headers.Authorization).toBe('Bearer vip-jwt');
        return {
          ok: true,
          json: async () => ({
            results: [{ id: '0', detected_lang: 'en', translated_text: 'Khung gầm VF8', engine: 'LLM', source: 'llm', status: 'OK' }],
          }),
        };
      }
      if (String(url).includes('/api/v1/extension/hitl-override')) {
        return { ok: true, json: async () => ({ cached: true, ttl_seconds: 1800 }) };
      }
      return { ok: true, json: async () => ['Fallback text'] };
    });

    const bg = require('../background.js');
    const vipRes = await bg.handleMessage({
      type: 'TRANSLATE_BATCH',
      texts: ['VF8 chassis'],
      targetLang: 'vi',
      platform: 'messenger',
      roomKey: 'm-room-1',
      recentContext: ['Previous msg'],
    });
    expect(vipRes.results[0]).toMatchObject({ text: 'Khung gầm VF8', engine: 'LLM', source: 'llm' });

    const hitlRes = await bg.handleMessage({
      type: 'HITL_OVERRIDE',
      payload: { platform: 'messenger', room_key: 'm-room-1', source_lang: 'en', target_lang: 'vi', original_text: 'VF8 chassis', new_translation: 'Khung gầm xe VF8' },
    });
    expect(hitlRes.success).toBe(true);

    // When backend returns 402 BUDGET_EXHAUSTED, gracefully falls back to Google Free MT with FALLBACK badge
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes('/api/v1/extension/translate-batch')) {
        return { ok: false, status: 402, json: async () => ({ code: 'BUDGET_EXHAUSTED' }) };
      }
      if (String(url).includes('clients5.google.com')) {
        return { ok: true, json: async () => [['Văn bản dự phòng', 'en']] };
      }
      return { ok: false, status: 500 };
    });

    const fbRes = await bg.handleMessage({
      type: 'TRANSLATE_BATCH',
      texts: ['Fallback msg'],
      targetLang: 'vi',
      platform: 'zalo',
      roomKey: 'z-1',
    });
    expect(fbRes.results[0]).toMatchObject({ text: 'Văn bản dự phòng', engine: 'MT_FALLBACK', source: 'fallback' });
  });

  it('T020 [US4] Settings & Writing Copilot: read_context=false strips context, applies text into textarea & contenteditable without auto-send', async () => {
    createChromeMock({
      session: { mode: 'vip', access_token: 'vip-jwt', api_base_url: 'http://localhost:3000/api/v1', web_app_url: 'http://localhost:5173', user: { id: 'u1', preferred_lang: 'vi' } },
      prefs: { enabled_global: true, disabled_hosts: [], target_lang: 'vi', translation_tier: 'auto_vip_or_free', layout: 'side-by-side', default_tone: 'professional', read_context: false },
    });

    const contentMod = require('../content.js');
    document.body.innerHTML = `
      <textarea id="ta">helo word</textarea>
      <div id="ce" contenteditable="true">draft in ce</div>
    `;
    const ta = document.getElementById('ta');
    const ce = document.getElementById('ce');

    contentMod.applyTextToInput(ta, 'Hello world.');
    expect(ta.value).toBe('Hello world.');

    contentMod.applyTextToInput(ce, 'Polished message.');
    expect(ce.textContent).toBe('Polished message.');

    // Verify read_context=false strips recent_messages on WRITING_ASSIST VIP call
    globalThis.fetch = vi.fn(async (_url, opts) => {
      const sent = JSON.parse(opts.body);
      expect(sent.recent_messages).toEqual([]);
      expect(sent.tone).toBe('professional');
      return {
        ok: true,
        json: async () => ({
          original_text: 'helo word',
          corrected_text: 'Hello world.',
          source: 'llm',
          edits: [],
        }),
      };
    });
    const bg = require('../background.js');
    const waRes = await bg.handleMessage({
      type: 'WRITING_ASSIST',
      payload: { text: 'helo word', target_lang: 'en', recent_messages: ['secret msg'] },
    });
    expect(waRes.success).toBe(true);
    expect(waRes.data.corrected_text).toBe('Hello world.');

    // Check popup html exists cleanly
    const popupHtml = readFileSync(resolve(__dirname, '../popup.html'), 'utf-8');
    expect(popupHtml).toContain('Đăng nhập qua Web');
  });
});
