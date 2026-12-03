/* global chrome */
const STORAGE_KEYS = [
  'lc_token',
  'lc_user',
  'lc_backend_url',
  'lc_target_lang',
  'lc_default_tone',
  'lc_read_context',
];

function showAlert(msg, type = 'error') {
  const el = document.getElementById('status-alert');
  if (!el) return;
  if (!msg) {
    el.className = 'alert';
    el.textContent = '';
    return;
  }
  el.className = `alert ${type}`;
  el.textContent = msg;
}

function renderState(data) {
  const loginView = document.getElementById('login-view');
  const sessionView = document.getElementById('session-view');
  const backendInput = document.getElementById('backend-url');

  if (backendInput && data.lc_backend_url) {
    backendInput.value = data.lc_backend_url;
  }

  if (data.lc_token && data.lc_user) {
    loginView.classList.add('hidden');
    sessionView.classList.remove('hidden');
    document.getElementById('user-name').textContent = data.lc_user.display_name || data.lc_user.email;
    document.getElementById('user-email').textContent = data.lc_user.email || '';
    document.getElementById('target-lang').value = data.lc_target_lang || '';
    document.getElementById('default-tone').value = data.lc_default_tone || 'fix_only';
    document.getElementById('read-context').checked = data.lc_read_context !== false;
  } else {
    loginView.classList.remove('hidden');
    sessionView.classList.add('hidden');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get(STORAGE_KEYS, (data) => {
    renderState(data || {});
  });

  document.getElementById('login-view').addEventListener('submit', async (e) => {
    e.preventDefault();
    showAlert('');
    const backendUrl = document.getElementById('backend-url').value.trim().replace(/\/+$/, '');
    const email = document.getElementById('email').value.trim().toLowerCase();
    const password = document.getElementById('password').value;
    const btn = document.getElementById('login-btn');
    btn.disabled = true;
    btn.textContent = 'Đang đăng nhập...';

    try {
      const res = await fetch(`${backendUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403 && payload?.code === 'LOCKED') {
          showAlert('Tài khoản của bạn đã bị khóa (LOCKED). Vui lòng liên hệ Quản trị viên.', 'error');
        } else {
          showAlert(payload?.message || `Đăng nhập thất bại (HTTP ${res.status}).`, 'error');
        }
        return;
      }

      const nextState = {
        lc_token: payload.access_token,
        lc_user: payload.user,
        lc_backend_url: backendUrl,
        lc_default_tone: 'fix_only',
        lc_read_context: true,
      };
      chrome.storage.local.set(nextState, () => {
        showAlert('Đăng nhập thành công!', 'ok');
        renderState(nextState);
      });
    } catch {
      showAlert('Không kết nối được tới máy chủ Backend. Kiểm tra lại địa chỉ API.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Đăng nhập';
    }
  });

  document.getElementById('save-prefs-btn').addEventListener('click', () => {
    const prefs = {
      lc_target_lang: document.getElementById('target-lang').value,
      lc_default_tone: document.getElementById('default-tone').value || 'fix_only',
      lc_read_context: document.getElementById('read-context').checked,
    };
    chrome.storage.local.set(prefs, () => {
      showAlert('Đã lưu cài đặt Extension.', 'ok');
    });
  });

  document.getElementById('logout-btn').addEventListener('click', () => {
    chrome.storage.local.remove(['lc_token', 'lc_user'], () => {
      showAlert('Đã đăng xuất.', 'ok');
      renderState({});
    });
  });
});
