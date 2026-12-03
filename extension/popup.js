// LinguaChat Browser Extension Popup Controller (003-chrome-extension)

const DEFAULT_SESSION = {
  mode: 'guest',
  access_token: null,
  api_base_url: 'http://localhost:3000/api/v1',
  web_app_url: 'http://localhost:5173',
  user: null,
};

const DEFAULT_PREFS = {
  enabled_global: true,
  disabled_hosts: [],
  target_lang: 'vi',
  translation_tier: 'auto_vip_or_free',
  layout: 'side-by-side',
  default_tone: 'fix_only',
  read_context: true,
};

let activeHost = '';

async function initPopup() {
  if (chrome?.tabs?.query) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.url) activeHost = new URL(tab.url).hostname;
    } catch {}
  }

  const data = await chrome.storage.local.get(['session', 'prefs']);
  const session = { ...DEFAULT_SESSION, ...(data.session || {}) };
  const prefs = { ...DEFAULT_PREFS, ...(data.prefs || {}) };
  renderState(session, prefs);

  document.getElementById('loginWebBtn')?.addEventListener('click', () => {
    const webAppUrl = document.getElementById('webAppUrl')?.value?.trim() || session.web_app_url;
    chrome.runtime.sendMessage({ type: 'OPEN_WEB_LOGIN', webAppUrl });
  });

  document.getElementById('syncBtn')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'SYNC_SESSION' }, (res) => {
      if (res?.session) renderState(res.session, prefs);
      if (res?.code === 'LOCKED' || res?.code === 'UNAUTHORIZED') {
        showStatus('Phiên hết hạn hoặc tài khoản bị khóa — đã hạ về chế độ Guest.');
      } else if (res?.success) {
        showStatus('Đã đồng bộ phiên VIP thành công.');
      }
    });
  });

  document.getElementById('logoutBtn')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'LOGOUT_EXTENSION' }, (res) => {
      if (res?.session) renderState(res.session, prefs);
    });
  });

  const savePrefs = async (patch) => {
    const cur = await chrome.storage.local.get(['prefs']);
    const next = { ...DEFAULT_PREFS, ...(cur.prefs || {}), ...patch };
    await chrome.storage.local.set({ prefs: next });
  };

  document.getElementById('enabledGlobal')?.addEventListener('change', (e) => savePrefs({ enabled_global: e.target.checked }));
  document.getElementById('readContext')?.addEventListener('change', (e) => savePrefs({ read_context: e.target.checked }));
  document.getElementById('targetLang')?.addEventListener('change', (e) => savePrefs({ target_lang: e.target.value }));
  document.getElementById('layoutMode')?.addEventListener('change', (e) => savePrefs({ layout: e.target.value }));
  document.getElementById('defaultTone')?.addEventListener('change', (e) => savePrefs({ default_tone: e.target.value }));

  document.getElementById('translationTier')?.addEventListener('change', async (e) => {
    const st = await chrome.storage.local.get(['session']);
    const isVip = st.session?.mode === 'vip' && Boolean(st.session?.access_token);
    if (!isVip && e.target.value !== 'free_only') {
      showStatus('Tính năng VIP — Hãy bấm "Đăng nhập qua Web" để bật AI.');
      e.target.value = 'free_only';
      return;
    }
    await savePrefs({ translation_tier: e.target.value });
  });

  document.getElementById('enabledHost')?.addEventListener('change', async (e) => {
    if (!activeHost) return;
    const cur = await chrome.storage.local.get(['prefs']);
    const list = new Set((cur.prefs?.disabled_hosts || []).filter(Boolean));
    if (e.target.checked) list.delete(activeHost);
    else list.add(activeHost);
    await savePrefs({ disabled_hosts: Array.from(list) });
  });

  document.getElementById('saveServerBtn')?.addEventListener('click', async () => {
    const webAppUrl = document.getElementById('webAppUrl')?.value?.trim() || DEFAULT_SESSION.web_app_url;
    const apiBaseUrl = document.getElementById('apiBaseUrl')?.value?.trim() || DEFAULT_SESSION.api_base_url;
    const cur = await chrome.storage.local.get(['session']);
    const nextSession = { ...DEFAULT_SESSION, ...(cur.session || {}), web_app_url: webAppUrl, api_base_url: apiBaseUrl };
    await chrome.storage.local.set({ session: nextSession });
    showStatus('Đã lưu URL Web & Backend.');
  });
}

function showStatus(msg) {
  const el = document.getElementById('statusMsg');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
}

function renderState(session, prefs) {
  const isVip = session.mode === 'vip' && Boolean(session.access_token);
  const badge = document.getElementById('modeBadge');
  const userInfo = document.getElementById('userInfo');
  const loginBtn = document.getElementById('loginWebBtn');
  const vipActions = document.getElementById('vipActions');

  if (badge) {
    badge.textContent = isVip ? 'VIP ✨' : 'GUEST';
    badge.className = `badge ${isVip ? 'badge-vip' : 'badge-guest'}`;
  }
  if (userInfo) {
    userInfo.textContent = isVip
      ? `Đã đồng bộ: ${session.user?.display_name || session.user?.email} (${(session.user?.preferred_lang || 'vi').toUpperCase()})`
      : 'Chưa đăng nhập — chỉ dùng Google Translate miễn phí. Các tính năng VIP AI & Glossary đang khóa.';
  }
  if (loginBtn) loginBtn.style.display = isVip ? 'none' : 'block';
  if (vipActions) vipActions.style.display = isVip ? 'block' : 'none';

  if (session.last_error === 'LOCKED') {
    showStatus('Tài khoản đang bị khóa (LOCKED) — đã chuyển về chế độ Guest.');
  } else if (session.last_error === 'UNAUTHORIZED') {
    showStatus('Phiên đăng nhập đã hết hạn — hãy đăng nhập lại qua Web.');
  }

  const eg = document.getElementById('enabledGlobal');
  const eh = document.getElementById('enabledHost');
  const rc = document.getElementById('readContext');
  const tier = document.getElementById('translationTier');
  const tl = document.getElementById('targetLang');
  const lm = document.getElementById('layoutMode');
  const dt = document.getElementById('defaultTone');
  const webIn = document.getElementById('webAppUrl');
  const apiIn = document.getElementById('apiBaseUrl');

  if (eg) eg.checked = prefs.enabled_global !== false;
  if (eh) eh.checked = !activeHost || !(prefs.disabled_hosts || []).includes(activeHost);
  if (rc) rc.checked = prefs.read_context !== false;
  if (tier) tier.value = isVip ? prefs.translation_tier : 'free_only';
  if (tl) tl.value = prefs.target_lang || 'vi';
  if (lm) lm.value = prefs.layout || 'side-by-side';
  if (dt) dt.value = prefs.default_tone || 'fix_only';
  if (webIn && session.web_app_url) webIn.value = session.web_app_url;
  if (apiIn && session.api_base_url) apiIn.value = session.api_base_url;
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', initPopup);
}
