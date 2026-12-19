// Exam Prep Studio – AI bridge: content script that runs on the Exam Prep Studio website.
// It relays messages between the page (window.postMessage) and the extension's service
// worker (a runtime port), so the website can ask this Chrome to run prompts on ChatGPT,
// DeepSeek, Claude… with nothing installed except this extension.
(() => {
  if (window.__examPrepBridge) return; // injected twice (static + custom site)
  window.__examPrepBridge = true;

  const VERSION = chrome.runtime.getManifest().version;
  document.documentElement.dataset.examPrepExt = VERSION; // the page checks this to know we are here

  const toPage = (msg) => window.postMessage({ __examPrep: 'ext', ...msg }, location.origin);
  const pending = new Set();
  let port = null;

  function getPort() {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'exam-prep-page' });
    port.onMessage.addListener((msg) => {
      if (msg?.kind === 'done' || msg?.kind === 'error') pending.delete(msg.id);
      toPage(msg);
    });
    port.onDisconnect.addListener(() => {
      port = null;
      for (const id of pending) toPage({ id, kind: 'error', error: 'The Exam Prep extension restarted. Please try again.' });
      pending.clear();
    });
    return port;
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.__examPrep !== 'page') return;
    const { id, type, payload } = e.data;
    if (type === 'ping') return toPage({ id, kind: 'done', result: { version: VERSION } });
    if (type !== 'cancel') pending.add(id);
    try {
      getPort().postMessage({ id, type, payload });
    } catch {
      pending.delete(id);
      toPage({ id, kind: 'error', error: 'The Exam Prep extension was updated or reloaded. Reload this page (F5) and try again.' });
    }
  });

  toPage({ kind: 'ready', version: VERSION });
})();
