// Talks to the "Exam Prep Studio – AI bridge" Chrome extension straight from this page:
// window.postMessage ↔ the extension's content script (extension/bridge-content.js).
// Works on the hosted website — no server on the user's PC.
import { useSyncExternalStore } from 'react';

/** Version of the extension in the extension folder of this build (see vite.config.js). */
export const LATEST_EXT_VERSION = typeof __EXT_VERSION__ === 'string' ? __EXT_VERSION__ : '0.0.0';
export const EXT_ZIP_URL = '/exam-prep-extension.zip';

const handlers = new Map(); // request id -> message handler
const watchers = new Set();
let announced = null;

if (typeof window !== 'undefined') {
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.__examPrep !== 'ext') return;
    const m = e.data;
    if (m.kind === 'ready') {
      announced = m.version;
      watchers.forEach((w) => w());
      return;
    }
    handlers.get(m.id)?.(m);
  });
}

/** Installed extension version, or null. */
export function extVersion() {
  return (typeof document !== 'undefined' && document.documentElement.dataset.examPrepExt) || announced || null;
}
export const hasExtension = () => Boolean(extVersion());

export function useExtension() {
  return useSyncExternalStore(
    (w) => {
      watchers.add(w);
      return () => watchers.delete(w);
    },
    extVersion
  );
}

/** "1.10.0" > "1.9.2" */
export function isOlder(v, than) {
  const a = String(v || '0').split('.').map(Number);
  const b = String(than || '0').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
  return false;
}

const newId = () => 'x_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const send = (msg) => window.postMessage({ __examPrep: 'page', ...msg }, window.location.origin);

/**
 * One request to the extension. onUpdate gets progress patches ({ step, text, results, warning }).
 * Resolves with the final result; rejects with the extension's error (err.chatUrl when known).
 */
function request(type, payload, { onUpdate, signal, timeoutMs, onId } = {}) {
  if (!hasExtension()) return Promise.reject(new Error(EXT_NEEDED));
  const id = newId();
  onId?.(id);
  return new Promise((resolve, reject) => {
    let timer = null;
    const finish = () => {
      handlers.delete(id);
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      send({ id: newId(), type: 'cancel', payload: { id } });
      finish();
      reject(new Error('Cancelled.'));
    };
    handlers.set(id, (m) => {
      if (m.kind === 'update') onUpdate?.(m.patch || {});
      else if (m.kind === 'done') {
        finish();
        resolve(m.result);
      } else if (m.kind === 'error') {
        finish();
        reject(Object.assign(new Error(m.error || 'Failed in the Exam Prep extension.'), { chatUrl: m.chatUrl || null }));
      }
    });
    if (signal?.aborted) return onAbort();
    signal?.addEventListener('abort', onAbort, { once: true });
    if (timeoutMs) {
      timer = setTimeout(() => {
        finish();
        reject(new Error('The Exam Prep extension did not answer. Reload this page and try again.'));
      }, timeoutMs);
    }
    send({ id, type, payload });
  });
}

export const EXT_NEEDED =
  'Add the free "Exam Prep Studio – AI bridge" extension to Chrome first (Settings → AI bridge → Download). It runs your prompts in your own ChatGPT / DeepSeek / Claude tabs. Then reload this page.';

export const extPing = () => request('hello', null, { timeoutMs: 4000 });

/** Run one prompt on one AI site. job = { provider, site, prompt, chatUrl?, attachment?, timeoutSec? } */
export const extRun = (job, opt) => request('run', job, opt);

/** Google-dork research: { queries, perQuery, maxPages } → { results, pages, pdfs } */
export const extResearch = (opts, opt) => request('research', opts, opt);

/** Download a PDF found by research (the extension fetches it; this page reads it). */
export const extFetchPdf = (url) => request('fetch-pdf', { url }, { timeoutMs: 90_000 });

/** Open web pages (e.g. every AI site, to check you are logged in). */
export const extOpen = (urls) => request('open', { urls }, { timeoutMs: 15_000 });

/** Bring the AI tab of a running prompt to the front (extension 1.4+). Resolves { ok }. */
export const extShow = (runId) => request('show', { id: runId }, { timeoutMs: 8000 });
