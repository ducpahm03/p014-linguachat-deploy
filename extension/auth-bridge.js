// LinguaChat Auth Bridge — runs ONLY on LinguaChat Web App origin (?connect_extension=1)
// Relays user-confirmed Web App login session to background.js safely.

function handleWindowAuthMessage(event) {
  if (!event || event.source !== window) return;
  if (event.origin !== window.location.origin) return;
  const msg = event.data;
  if (!msg || msg.type !== 'LINGUACHAT_EXTENSION_AUTH') return;
  if (!msg.payload?.access_token || !msg.payload?.user) return;

  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage(
      {
        type: 'SAVE_EXTENSION_AUTH',
        payload: msg.payload,
      },
      () => {},
    );
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', handleWindowAuthMessage);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { handleWindowAuthMessage };
}
