// Exam Prep Studio – AI bridge (Chrome extension, service worker).
//
// The Exam Prep Studio website talks to this extension directly: bridge-content.js runs on
// the website and relays its requests here over a runtime port. For each job the extension
// opens the AI chat site in THIS Chrome (your own profile, so you are already logged in),
// types the prompt, sends it, watches the answer and streams it back to the website.
// No remote debugging, no API keys, nothing else to install.
//
// Optional, for developers: an Exam Prep Studio server can also hand out jobs by
// long-polling /api/bridge/ext/poll. Set its address under "Developer" in the popup.
const VERSION = chrome.runtime.getManifest().version;
const LOGIN_URL = /(sign[_-]?in|log[_-]?in|signup|sign[_-]?up|\/auth|accounts\.google)/i;
// The only sites a job may open and type into. A new AI site needs an extension update.
const AI_HOSTS = ['chatgpt.com', 'chat.openai.com', 'claude.ai', 'gemini.google.com', 'chat.deepseek.com', 'copilot.com', 'copilot.microsoft.com', 'perplexity.ai'];
const CUSTOM_SCRIPT_ID = 'exam-prep-custom-sites';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = new Map(); // jobId -> { cancelled }
const seen = new Set(); // job ids already handled (a server may resend)
const queues = {}; // one job at a time per AI site
let loopRunning = false;

const hostOf = (u) => {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
};
const isAiUrl = (u) => /^https:\/\//.test(u || '') && AI_HOSTS.some((h) => hostOf(u) === h || hostOf(u).endsWith('.' + h));

const waiting = {}; // key -> jobs queued or running
function enqueue(key, fn) {
  waiting[key] = (waiting[key] || 0) + 1;
  const p = (queues[key] || Promise.resolve()).then(fn).finally(() => waiting[key]--);
  queues[key] = p.catch(() => {});
  return p;
}

async function setStatus(error = '') {
  await chrome.storage.session.set({ status: { error, at: Date.now(), busy: running.size } }).catch(() => {});
  await chrome.action.setBadgeText({ text: error ? '!' : running.size ? String(running.size) : '' }).catch(() => {});
  await chrome.action.setBadgeBackgroundColor({ color: error ? '#dc2626' : '#1d4ed8' }).catch(() => {});
}

// ---------------------------------------------------------------- the website (direct link)
const post = (port, msg) => {
  try {
    port.postMessage(msg);
  } catch {
    /* the page was closed */
  }
};

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'exam-prep-page') return;
  const mine = new Set(); // jobs started by this page: stopped when the page goes away
  port.onDisconnect.addListener(() => {
    for (const id of mine) {
      const st = running.get(id);
      if (st) st.cancelled = true;
    }
  });
  port.onMessage.addListener((msg) => {
    handlePage(port, mine, msg || {}).catch((e) => post(port, { id: msg?.id, kind: 'error', error: String(e?.message || e) }));
  });
});

// A report() for jobs from the website: progress → 'update', end → 'done' / 'error'.
function pageReporter(port, id) {
  return async (patch) => {
    if (patch.state === 'done') {
      const { state, ...result } = patch;
      post(port, { id, kind: 'done', result });
    } else if (patch.state === 'error') post(port, { id, kind: 'error', error: patch.error, chatUrl: patch.chatUrl || null });
    else post(port, { id, kind: 'update', patch });
  };
}

async function handlePage(port, mine, { id, type, payload }) {
  if (type === 'hello') return post(port, { id, kind: 'done', result: { version: VERSION, busy: running.size } });
  if (type === 'cancel') {
    const st = running.get(payload?.id);
    if (st) st.cancelled = true;
    return;
  }
  if (type === 'open') {
    const urls = (payload?.urls || []).filter((u) => /^https:\/\//.test(u)).slice(0, 10);
    await openUrls(urls);
    return post(port, { id, kind: 'done', result: { ok: true } });
  }
  if (type === 'fetch-pdf') return post(port, { id, kind: 'done', result: await fetchPdf(payload?.url) });
  if (type === 'show') {
    // "Show tab" in the site's AI jobs panel: bring that prompt's AI tab to the front.
    const tabId = running.get(payload?.id)?.tabId;
    if (tabId) await focusTab(tabId);
    return post(port, { id, kind: 'done', result: { ok: Boolean(tabId) } });
  }

  const report = pageReporter(port, id);
  const st = { cancelled: false };
  if (type === 'run') {
    running.set(id, st);
    mine.add(id);
    setStatus();
    const job = { ...payload, id };
    if (waiting[job.provider]) report({ step: 'Waiting for the previous job on this site…' });
    return enqueue(job.provider || 'any', () => runJob(job, report, st)).finally(() => mine.delete(id));
  }
  if (type === 'research') {
    running.set(id, st);
    mine.add(id);
    setStatus();
    return enqueue('research', () => runResearch({ ...payload, id }, report, st)).finally(() => mine.delete(id));
  }
  if (type === 'inspect') return post(port, { id, kind: 'done', result: await inspectTab(payload || {}) });
  post(port, { id, kind: 'error', error: `Unknown request "${type}". Update the Exam Prep extension.` });
}

// PDFs found by research: fetched here (no cookies sent), read as text by the website.
async function fetchPdf(url) {
  if (!/^https?:\/\//i.test(url || '') || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(hostOf(url))) throw new Error('Not a public web address.');
  const res = await fetch(url, { credentials: 'omit', redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.length > 20 * 1024 * 1024) throw new Error('PDF is larger than 20 MB.');
  if (String.fromCharCode(...buf.slice(0, 5)) !== '%PDF-') throw new Error('Not a PDF file.');
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { base64: btoa(bin), size: buf.length };
}

// ---------------------------------------------------------------- the website's address
// Exam Prep Studio sites besides the built-in ones (added in the popup).
async function syncCustomSites() {
  const { customSites = [] } = await chrome.storage.local.get('customSites');
  const old = await chrome.scripting.getRegisteredContentScripts({ ids: [CUSTOM_SCRIPT_ID] }).catch(() => []);
  if (old.length) await chrome.scripting.unregisterContentScripts({ ids: [CUSTOM_SCRIPT_ID] });
  if (!customSites.length) return;
  await chrome.scripting.registerContentScripts([
    { id: CUSTOM_SCRIPT_ID, matches: customSites.map((o) => `${o}/*`), js: ['bridge-content.js'], runAt: 'document_start', persistAcrossSessions: true },
  ]);
}

// ---------------------------------------------------------------- optional server link (developers)
async function serverBase() {
  const { server } = await chrome.storage.local.get('server');
  return (server || '').replace(/\/+$/, '');
}

async function api(path, body) {
  const res = await fetch(`${await serverBase()}/api/bridge/ext${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', 'x-exam-prep-ext': '1' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Server answered ${res.status}`);
  return res.json();
}

function serverReporter(id, st) {
  return async (patch) => {
    try {
      const r = await api('/update', { id, ...patch });
      if (r?.cancelled) st.cancelled = true;
    } catch {
      /* server restarting — the next report will get through */
    }
  };
}

function serverJob(job, kind) {
  if (!job?.id || seen.has(job.id)) return;
  seen.add(job.id);
  if (seen.size > 500) seen.delete(seen.values().next().value);
  const st = { cancelled: false };
  running.set(job.id, st);
  const report = serverReporter(job.id, st);
  if (kind === 'research') enqueue('research', () => runResearch(job, report, st));
  else enqueue(job.provider || 'any', () => runJob(job, report, st));
}

async function loop() {
  if (loopRunning || !(await serverBase())) return;
  loopRunning = true;
  try {
    while (await serverBase()) {
      await chrome.runtime.getPlatformInfo(); // any extension API call keeps the service worker alive
      let cmd;
      try {
        cmd = await api(`/poll?v=${VERSION}&busy=${running.size}`);
        await setStatus();
      } catch (e) {
        await setStatus(`Cannot reach the app server at ${await serverBase()} (${e.message}).`);
        await sleep(3000);
        continue;
      }
      if (!cmd?.type) continue;
      if (cmd.type === 'job') serverJob(cmd.job, 'job');
      else if (cmd.type === 'research') serverJob(cmd.job, 'research');
      else if (cmd.type === 'inspect') inspectTab(cmd).then((result) => api('/reply', { reqId: cmd.reqId, result })).catch(() => {});
      else if (cmd.type === 'open') openUrls(cmd.urls || []).catch(() => {});
    }
  } finally {
    loopRunning = false;
    setStatus();
  }
}

// ---------------------------------------------------------------- start-up
chrome.runtime.onInstalled.addListener(() => {
  syncCustomSites().catch(() => {});
  loop();
});
chrome.runtime.onStartup.addListener(loop);
chrome.alarms.create('exam-prep-keepalive', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(loop);
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg === 'wake') loop();
  if (msg === 'sites') {
    syncCustomSites().then(() => reply({ ok: true }), (e) => reply({ ok: false, error: e.message }));
    return true;
  }
});
loop();

// ---------------------------------------------------------------- in-page code
// Runs inside the AI site's page (main world). Must be self-contained.
function pageAct(action, site, payload) {
  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const all = (sel) => {
    try {
      return [...document.querySelectorAll(sel)];
    } catch {
      return [];
    }
  };
  const lastVisible = (sels) => {
    for (const s of sels || []) {
      const els = all(s).filter(isVisible);
      if (els.length) return els[els.length - 1];
    }
    return null;
  };
  const getInput = () => lastVisible(site.input);
  const isField = (el) => el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT');

  // Rendered answer → text close to what the AI typed: math back to $LaTeX$ (KaTeX keeps
  // the source in an <annotation>), bold back to **…**, screen-reader labels and buttons dropped.
  // querySelectorAll that also looks inside open shadow roots (code / JSON viewers can live there).
  const deepAll = (root, sel) => {
    const out = [];
    const visit = (r) => {
      try {
        out.push(...r.querySelectorAll(sel));
      } catch {
        return;
      }
      for (const h of r.querySelectorAll('*')) if (h.shadowRoot) visit(h.shadowRoot);
    };
    visit(root);
    return out;
  };

  const domToText = (root) => {
    const BLOCK = /^(P|DIV|LI|UL|OL|PRE|H[1-6]|TR|TABLE|BLOCKQUOTE|SECTION|ARTICLE|HR)$/;
    let out = '';
    const nl = () => {
      if (out && !out.endsWith('\n')) out += '\n';
    };
    const walk = (n) => {
      if (n.nodeType === 3) {
        out += n.nodeValue;
        return;
      }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      const cls = typeof n.className === 'string' ? n.className : '';
      if (/^(BUTTON|SVG|svg|STYLE|SCRIPT|NOSCRIPT)$/.test(tag) || /(^|\s)sr-only(\s|$)/.test(cls)) return;
      if (n.hasAttribute('data-math')) {
        out += (/display|block/.test(cls) ? '$$' : '$') + n.getAttribute('data-math') + (/display|block/.test(cls) ? '$$' : '$');
        return;
      }
      if (/(^|\s)katex(-display)?(\s|$)/.test(cls)) {
        const tex = n.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
        if (tex != null) {
          const d = /katex-display/.test(cls);
          out += (d ? '$$' : '$') + tex.trim() + (d ? '$$' : '$');
          return;
        }
      }
      if (/(^|\s)katex-mathml(\s|$)/.test(cls) || tag === 'math') return;
      if (tag === 'BR') {
        out += '\n';
        return;
      }
      const block = BLOCK.test(tag);
      if (block) nl();
      const txt = (n.textContent || '').trim();
      const wrap = (tag === 'STRONG' || tag === 'B') && txt ? '**' : (tag === 'EM' || tag === 'I') && txt ? '_' : tag === 'CODE' && n.parentElement?.tagName !== 'PRE' ? '`' : '';
      out += wrap;
      // What is on screen: a shadow root instead of the host's own children, slots filled in.
      const kids = n.shadowRoot ? n.shadowRoot.childNodes : tag === 'SLOT' ? n.assignedNodes({ flatten: true }) : n.childNodes;
      for (const c of kids) walk(c);
      out += wrap;
      if (block) nl();
    };
    walk(root);
    return out.replace(/\n{3,}/g, '\n\n');
  };
  const inputText = (el) => (el ? (isField(el) ? el.value : el.innerText) || '' : '');

  if (action === 'probe') return { input: Boolean(getInput()), url: location.href };

  // The whole answer "turn" of an answer element (Gemini: <model-response>, with the JSON
  // viewer next to the text, not inside it).
  const turnOf = (el) => el.closest('model-response') || el;
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // No answer selector matches (the site changed its layout): every answer of this app is JSON,
  // so take the blocks on the page that start like JSON, outside the message box and not
  // copied from your own prompt (payload.prompt, which can contain JSON examples).
  const jsonBlocks = (prompt) => {
    const box = getInput();
    const mine = norm(prompt);
    const tops = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!/^\s*(```(json)?\s*)?[{[]/.test(n.nodeValue || '')) continue;
      let el = n.parentElement;
      if (!el || (box && (box.contains(el) || el.contains(box)))) continue;
      const start = norm(el.textContent).slice(0, 12);
      if (!start) continue;
      // Climb to the largest element that still starts with this JSON.
      while (el.parentElement && el.parentElement !== document.body && norm(el.parentElement.textContent).startsWith(start) && !(box && el.parentElement.contains(box))) el = el.parentElement;
      const head = norm(el.textContent).slice(0, 80);
      if (head.length < 40 || tops.includes(el) || (mine && mine.includes(head))) continue;
      tops.push(el);
    }
    return tops.filter((el) => !tops.some((o) => o !== el && o.contains(el)));
  };

  if (action === 'read') {
    let els = [];
    for (const s of site.response || []) {
      els = all(s);
      if (els.length) break;
    }
    let el = els[els.length - 1];
    let text = '';
    if (!el) {
      // Fallback 1: the last JSON code block on the page, outside the message box.
      const box = getInput();
      const pre = deepAll(document.body, 'pre')
        .filter((p) => !(box && box.contains(p)) && /^\s*[[{]/.test(p.textContent || '') && (p.textContent || '').length > 40)
        .pop();
      if (pre) {
        el = pre;
        els = [pre];
      } else {
        // Fallback 2: JSON written as plain text (Copilot shows it that way).
        els = jsonBlocks(payload?.prompt);
        el = els[els.length - 1];
      }
    }
    if (el) {
      const turn = turnOf(el);
      // Gemini shows a JSON answer as a "Tree" by default; the JSON text exists only in its
      // "Code" view. Switch every such viewer in this answer to "Code" (the text appears
      // on a later read, a second or so after the click).
      for (const b of deepAll(turn, 'button, [role="tab"], [role="radio"]')) {
        const label = (b.textContent || b.getAttribute('aria-label') || '').trim();
        const on =
          b.getAttribute('aria-selected') === 'true' ||
          b.getAttribute('aria-pressed') === 'true' ||
          b.getAttribute('aria-checked') === 'true' ||
          /(^|\s)(mat-button-toggle-checked|selected|active)(\s|$)/.test(typeof b.className === 'string' ? b.className : '');
        if (/^code$/i.test(label) && !on && !b.disabled) {
          const box = b.closest('code-block, .code-block, [class*="code-block"], [class*="json"]') || b.parentElement?.parentElement;
          if (!box || !deepAll(box, 'pre').some((p) => (p.textContent || '').includes('{'))) b.click();
        }
      }
      // A code block is copied verbatim — prefer it (it holds the JSON). Looked for in the whole
      // answer turn, not only in the text part.
      const codes = deepAll(turn, 'pre code, pre').map((c) => c.textContent || '').filter((t) => t.includes('{'));
      if (codes.length) text = codes.sort((a, b) => b.length - a.length)[0];
      else {
        text = domToText(el).replace(/^\s*[\w .-]{2,20} (said|responded):\s*/, '');
        // The text part is empty (the answer is only a JSON viewer): read the whole turn.
        if (!text.trim() && turn !== el) text = domToText(turn);
      }
    }
    const streaming = site.streaming ? Boolean(document.querySelector(site.streaming)) : false;
    return {
      count: els.length,
      text: text.trim(),
      busy: streaming || Boolean(lastVisible(site.stop)),
      // A hidden page (background tab, window covered or minimised) may not draw the answer at all.
      hidden: document.visibilityState === 'hidden',
      inputLen: inputText(getInput()).trim().length,
      url: location.href,
    };
  }

  // The answer's own "Copy" button, when its text cannot be read from the page (Gemini's JSON
  // "Tree" view, unknown layouts). What the button copies is caught on its way to the clipboard
  // (your clipboard is left alone) and returned.
  if (action === 'copy') {
    return (async () => {
      let els = [];
      for (const s of site.response || []) {
        els = all(s);
        if (els.length) break;
      }
      if (!els.length) els = jsonBlocks(payload?.prompt);
      const el = els[els.length - 1];
      if (!el) return { ok: false, reason: 'no answer' };
      const root = turnOf(el);
      const labelOf = (b) =>
        ['aria-label', 'title', 'mattooltip', 'data-tooltip', 'data-testid', 'data-test-id'].map((a) => b.getAttribute(a) || '').join(' ') + ' ' + (b.textContent || '');
      const isCopy = (b) => /copy|content_copy/i.test(labelOf(b)) && !/link|share/i.test(labelOf(b));
      let btns = deepAll(root, 'button, [role="button"]').filter(isCopy);
      // The answer's action bar can sit right after it: look a few levels up, after the answer only.
      for (let p = root, i = 0; !btns.length && p.parentElement && i < 4; i++) {
        p = p.parentElement;
        btns = deepAll(p, 'button, [role="button"]').filter((b) => isCopy(b) && (root.contains(b) || root.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
      }
      if (!btns.length) return { ok: false, reason: 'no copy button' };
      // Prefer the copy button of the code / JSON block, else the answer's own.
      const btn = btns.find((b) => /code/i.test(labelOf(b)) || b.closest('code-block, [class*="code-block"], [class*="json"]')) || btns[0];

      let got = null;
      const take = (t) => {
        if (got == null && typeof t === 'string' && t.trim()) got = t;
      };
      const clip = navigator.clipboard;
      const setData = DataTransfer.prototype.setData;
      const exec = document.execCommand;
      try {
        if (clip) {
          clip.writeText = async (t) => take(t);
          clip.write = async (items) => {
            for (const it of items || []) if (it.types?.includes('text/plain')) take(await (await it.getType('text/plain')).text());
          };
        }
        DataTransfer.prototype.setData = function (type, value) {
          if (/^text(\/plain)?$/i.test(type)) take(value);
          return setData.call(this, type, value);
        };
        document.execCommand = function (cmd, ...rest) {
          if (String(cmd).toLowerCase() === 'copy') {
            const a = document.activeElement;
            if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) take(a.value.slice(a.selectionStart || 0, a.selectionEnd || a.value.length) || a.value);
            if (got != null) return true; // caught: the real clipboard is not touched
          }
          return exec.apply(document, [cmd, ...rest]);
        };
        btn.click();
        for (let i = 0; i < 30 && got == null; i++) await new Promise((r) => setTimeout(r, 100));
      } finally {
        if (clip) {
          delete clip.writeText;
          delete clip.write;
        }
        DataTransfer.prototype.setData = setData;
        delete document.execCommand;
      }
      return { ok: got != null, text: got || '', via: labelOf(btn).trim().slice(0, 40) };
    })();
  }

  // Start a new conversation (sites whose new-chat address can reopen the last one).
  if (action === 'newchat') {
    const b = all('button, a, [role="button"]').find((x) => isVisible(x) && /^new chat$/i.test((x.getAttribute('aria-label') || x.textContent || '').trim()));
    if (b) b.click();
    return { ok: Boolean(b) };
  }

  if (action === 'type' || action === 'paste') {
    const el = getInput();
    if (!el) return { ok: false };
    el.focus();
    if (isField(el)) {
      // React-controlled textarea: use the native setter so React notices the change.
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, payload);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    }
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges();
    sel.addRange(range);
    if (action === 'type' && document.execCommand('insertText', false, payload)) return { ok: true };
    const dt = new DataTransfer();
    dt.setData('text/plain', payload);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return { ok: true };
  }

  if (action === 'submit') {
    const btn = lastVisible(site.send);
    if (btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') {
      btn.click();
      return { via: 'button' };
    }
    const el = getInput();
    if (!el) return { via: 'none' };
    if (payload?.nearby) {
      // Second try: the send arrow is usually the last enabled button of the message box.
      let box = el;
      for (let i = 0; i < 5 && box.parentElement; i++) {
        box = box.parentElement;
        const cands = [...box.querySelectorAll('button, [role="button"]')].filter(
          (b) => isVisible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !/stop|cancel|pause|interrupt/i.test(`${b.getAttribute('aria-label') || ''} ${b.title || ''} ${b.textContent || ''}`)
        );
        if (cands.length) {
          cands[cands.length - 1].click();
          return { via: 'nearby' };
        }
      }
    }
    el.focus();
    for (const type of ['keydown', 'keypress', 'keyup']) {
      el.dispatchEvent(
        new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, charCode: type === 'keypress' ? 13 : 0, bubbles: true, cancelable: true })
      );
    }
    return { via: 'enter' };
  }

  if (action === 'attach') {
    let inp = null;
    for (const s of site.fileInput || ['input[type="file"]']) {
      inp = all(s)[0];
      if (inp) break;
    }
    if (!inp) return { ok: false };
    const bin = atob(payload.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], payload.name || 'syllabus.pdf', { type: payload.mime || 'application/pdf' }));
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true };
  }

  if (action === 'inspect') {
    const chain = [];
    if (payload) {
      const hits = all('body *').filter((e) => (e.innerText || '').includes(payload));
      let el = hits[hits.length - 1];
      for (let i = 0; el && i < 14; i++, el = el.parentElement) {
        chain.push(el.tagName.toLowerCase() + [...el.attributes].map((a) => `[${a.name}="${String(a.value).slice(0, 80)}"]`).join(''));
      }
    }
    const count = (sels) => Object.fromEntries((sels || []).map((q) => [q, all(q).length]));
    return {
      open: true,
      url: location.href,
      input: count(site.input),
      response: count(site.response),
      stop: count(site.stop),
      send: count(site.send),
      tail: document.body.innerText.slice(-1500),
      chain,
    };
  }
  return null;
}

async function act(tabId, action, site, payload = null) {
  for (let i = 0; ; i++) {
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: pageAct, args: [action, site, payload] });
      return r?.result;
    } catch (e) {
      // The page navigated (redirect, new chat id) while we were inside it: try again.
      if (i >= 4 || !/frame|navigat|context|document|tab was closed|No tab/i.test(e.message)) throw e;
      await sleep(1000);
    }
  }
}

// ---------------------------------------------------------------- tabs
let windowLock = Promise.resolve();

async function aiWindowTab(url) {
  // All AI tabs live in one extra window of THIS Chrome (same profile, same logins).
  const run = windowLock.then(async () => {
    const { aiWindowId } = await chrome.storage.session.get('aiWindowId');
    if (aiWindowId) {
      const w = await chrome.windows.get(aiWindowId).catch(() => null);
      if (w) return (await chrome.tabs.create({ windowId: w.id, url, active: true })).id;
    }
    const w = await chrome.windows.create({ url, focused: false, width: 1150, height: 900 });
    await chrome.storage.session.set({ aiWindowId: w.id });
    return w.tabs[0].id;
  });
  windowLock = run.catch(() => {});
  return run;
}

const norm = (u) => String(u || '').split('#')[0].replace(/\/+$/, '');

async function openTab(job) {
  if (job.chatUrl) {
    // An existing chat: use the tab you already have open for it, else open it.
    const tab = (await chrome.tabs.query({})).find((t) => norm(t.url) === norm(job.chatUrl));
    if (tab) return tab.id;
    return aiWindowTab(job.chatUrl);
  }
  const { siteTabs = {} } = await chrome.storage.session.get('siteTabs');
  const old = siteTabs[job.provider] && (await chrome.tabs.get(siteTabs[job.provider]).catch(() => null));
  if (old) {
    await chrome.tabs.update(old.id, { url: job.site.newChatUrl, active: true });
    return old.id;
  }
  const id = await aiWindowTab(job.site.newChatUrl);
  const fresh = (await chrome.storage.session.get('siteTabs')).siteTabs || {};
  fresh[job.provider] = id;
  await chrome.storage.session.set({ siteTabs: fresh });
  return id;
}

async function waitLoaded(tabId, ms = 60_000) {
  await sleep(400);
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const t = await chrome.tabs.get(tabId);
    if (t.status === 'complete') return t;
    await sleep(300);
  }
  return chrome.tabs.get(tabId);
}

async function focusTab(tabId) {
  const t = await chrome.tabs.get(tabId).catch(() => null);
  if (!t) return;
  await chrome.tabs.update(tabId, { active: true }).catch(() => {});
  await chrome.windows.update(t.windowId, { focused: true }).catch(() => {});
}

// AI sites draw their answer only while the page is on screen. When an AI tab is hidden and
// nothing new arrives, its window is brought to the front; once every job is finished, the
// window you were using (the app) comes back to the front.
let goBackTo = null; // { windowId, tabId } of what you were looking at before

async function bringForward(tabId) {
  const t = await chrome.tabs.get(tabId).catch(() => null);
  if (!t) return;
  if (!goBackTo) {
    const [cur] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
    if (cur && cur.id !== tabId) goBackTo = { windowId: cur.windowId, tabId: cur.id };
  }
  await chrome.tabs.update(tabId, { active: true }).catch(() => {});
  const w = await chrome.windows.get(t.windowId).catch(() => null);
  await chrome.windows.update(t.windowId, w?.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true }).catch(() => {});
}

async function giveFocusBack() {
  if (!goBackTo || running.size > 0) return;
  const { windowId, tabId } = goBackTo;
  goBackTo = null;
  await chrome.tabs.update(tabId, { active: true }).catch(() => {});
  await chrome.windows.update(windowId, { focused: true }).catch(() => {});
}

async function openUrls(urls) {
  for (const [i, url] of urls.entries()) await chrome.tabs.create({ url, active: i === 0 });
}

function loginError(site) {
  return Object.assign(new Error(`Not logged in to ${site.label}. Log in once in the tab that is now in front, then click Retry.`), { login: true });
}

// ---------------------------------------------------------------- one job
// True when the text starts a JSON object / array that is not closed yet (strings respected):
// the AI is still writing it, or the site cut it off.
function openJSON(text) {
  const t = String(text || '');
  const start = t.search(/[{[]/);
  if (start < 0) return false;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      if (--depth === 0) return false;
    }
  }
  return true;
}

// True when the text holds a JSON object / array that parses as it is (code fences allowed).
function parsesAsJSON(text) {
  const t = String(text || '').replace(/```(?:json)?/gi, '');
  const a = t.search(/[{[]/);
  const b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (a < 0 || b <= a) return false;
  try {
    JSON.parse(t.slice(a, b + 1));
    return true;
  } catch {
    return false;
  }
}

// Before typing into a chat that is used again: wait until its last answer is finished
// (no stop button, text not changing, its JSON closed), so it is never interrupted.
async function waitIdle(tabId, site, check, report, maxMs = 300_000) {
  const until = Date.now() + maxMs;
  let last = null;
  let since = Date.now();
  let told = false;
  let nudgedAt = 0;
  while (Date.now() < until) {
    check();
    const r = await act(tabId, 'read', site).catch(() => null);
    if (r) {
      if (r.text !== last) {
        last = r.text;
        since = Date.now();
      }
      const quiet = Date.now() - since;
      if (!r.busy && quiet >= (openJSON(r.text) ? 30_000 : 4000)) return;
      if (!told && (r.busy || quiet < 2000 || openJSON(r.text))) {
        told = true;
        await report({ step: `${site.label} is still writing its previous answer, waiting for it to finish…` });
      }
      if (r.hidden && quiet >= 5000 && Date.now() - nudgedAt > 20_000) {
        nudgedAt = Date.now();
        await bringForward(tabId);
      }
    }
    await sleep(1000);
  }
}

async function typeInto(tabId, site, text) {
  await act(tabId, 'type', site, text);
  await sleep(700);
  const r = await act(tabId, 'read', site);
  if ((r?.inputLen || 0) < Math.min(40, text.length / 2)) {
    await act(tabId, 'paste', site, text);
    await sleep(700);
  }
}

async function runJob(job, report, st) {
  const site = job.site || {};
  let tabId = null;
  const check = () => {
    if (st.cancelled) throw new Error('Cancelled.');
  };

  try {
    check();
    setStatus();
    if (!isAiUrl(job.chatUrl || site.newChatUrl)) throw new Error('That is not a supported AI chat site (ChatGPT, Claude, Gemini, DeepSeek, Copilot, Perplexity).');
    await report({ step: `Opening ${job.chatUrl ? 'your chat' : 'a new chat'} on ${site.label}…` });
    check();
    tabId = await openTab(job);
    st.tabId = tabId;
    await waitLoaded(tabId);
    await sleep(1500);
    if (LOGIN_URL.test((await chrome.tabs.get(tabId)).url || '')) throw loginError(site);
    await chrome.tabs.update(tabId, { active: true }).catch(() => {});
    // A chat used again may still be writing its previous answer (some sites hide the message
    // box meanwhile): wait for it first.
    if (job.chatUrl) {
      await sleep(3000); // let the old conversation finish loading
      await waitIdle(tabId, site, check, report);
    }

    const findBox = async () => {
      let probe = null;
      for (const until = Date.now() + 45_000; Date.now() < until; ) {
        check();
        probe = await act(tabId, 'probe', site).catch(() => null);
        if (probe?.input) return probe;
        await sleep(700);
      }
      if (LOGIN_URL.test((await chrome.tabs.get(tabId)).url || '')) throw loginError(site);
      throw new Error(`Could not find the message box on ${site.label} (${hostOf(probe?.url || '') || 'page not loaded'}). Are you logged in there? Is a popup covering it?`);
    };
    await findBox();
    // Copilot's chat address can reopen the last conversation: start a new one.
    if (!job.chatUrl && site.newChatButton) {
      const shown = await act(tabId, 'read', site).catch(() => null);
      if (shown?.count > 0) {
        await report({ step: `Starting a new chat on ${site.label}…` });
        if ((await act(tabId, 'newchat', site).catch(() => null))?.ok) {
          await sleep(2500);
          await findBox();
        }
      }
    }
    const readNow = () => act(tabId, 'read', site, { prompt: job.prompt });
    const before = (await readNow()) || { count: 0, text: '' };

    if (job.attachment?.base64) {
      await report({ step: 'Uploading PDF…' });
      const r = await act(tabId, 'attach', site, job.attachment).catch(() => null);
      if (r?.ok) await sleep(8000);
      else await report({ warning: 'Could not attach the PDF on this site; sent the text prompt only.' });
    }

    await report({ step: 'Typing the prompt…' });
    await typeInto(tabId, site, job.prompt);
    check();
    await report({ step: 'Sending…' });
    await act(tabId, 'submit', site);
    await report({ step: `Waiting for ${site.label} to answer…` });

    const timeoutMs = (Number(job.timeoutSec) || 600) * 1000;
    const sentAt = Date.now();
    let last = '';
    let stableSince = Date.now();
    let started = false;
    let resends = 0;
    let pushedAt = 0;
    let nudgedAt = 0;
    let sawBusy = false; // this site shows a stop button / streaming flag while it writes
    let prevText = before.text;
    let quietSince = Date.now();
    let lastCount = before.count;
    let copyTriedAt = 0;
    // What the answer's own Copy button copies (when its text cannot be read from the page).
    const copyAnswer = async () => {
      copyTriedAt = Date.now();
      const r = await act(tabId, 'copy', site, { prompt: job.prompt }).catch(() => null);
      return r?.ok ? String(r.text || '') : '';
    };
    while (Date.now() - sentAt < timeoutMs) {
      await sleep(1000);
      check();
      const now = await readNow().catch(() => null);
      if (!now) continue;
      lastCount = now.count;
      if (now.busy) sawBusy = true;
      if (now.text !== prevText) {
        prevText = now.text;
        quietSince = Date.now();
      }
      if (!started) {
        started = now.busy || now.count > before.count || Boolean(now.text && now.text !== before.text);
        if (!started) {
          if (LOGIN_URL.test(now.url)) throw loginError(site);
          // The prompt is still sitting in the box (popup, redirect, Enter ignored): send it again.
          // Never while the page is busy or text is still changing: that "send" spot can be a Stop button.
          if (resends < 3 && now.inputLen > 0 && !now.busy && Date.now() - quietSince > 8000 && Date.now() - sentAt > 10_000 * (resends + 1)) {
            resends++;
            await act(tabId, 'submit', site, { nearby: resends > 1 || !site.send?.length }).catch(() => {});
          }
          if (now.hidden && Date.now() - sentAt > 6000 && Date.now() - nudgedAt > 20_000) {
            nudgedAt = Date.now();
            await report({ step: `${site.label} tab is hidden, bringing it to the front so it can write…` });
            await bringForward(tabId);
          }
          continue;
        }
        stableSince = Date.now();
      }
      if (now.text !== last) {
        last = now.text;
        stableSince = Date.now();
      }
      if (Date.now() - pushedAt > 1500) {
        pushedAt = Date.now();
        await report({ step: `${site.label} is writing… ${last.length.toLocaleString()} characters`, text: last, chatUrl: now.url || undefined });
      }
      const stableMs = Date.now() - stableSince;
      // A hidden tab may stop drawing the answer: bring it on screen and keep reading.
      if (now.hidden && stableMs >= 5000 && Date.now() - nudgedAt > 20_000) {
        nudgedAt = Date.now();
        await bringForward(tabId);
        continue;
      }
      // Finished = no stop button and no new text for a while. Sites without a stop-button signal
      // (e.g. DeepSeek) get longer, and a JSON that is not closed yet much longer.
      const need = openJSON(last) ? (sawBusy ? 10_000 : 30_000) : sawBusy ? 3500 : 8000;
      if (last && !now.busy && stableMs >= need && (!now.hidden || stableMs >= 20_000)) break;
      if (last && stableMs >= 120_000) break; // stuck "busy" indicator
      // A new answer is there but nothing of it can be read (e.g. only a JSON viewer): its Copy button.
      const quiet = Date.now() - quietSince;
      if (!last.trim() && now.count > before.count && Date.now() - copyTriedAt > 15_000 && (now.busy ? quiet > 90_000 : quiet > 8000)) {
        const copied = await copyAnswer();
        if (copied.trim()) {
          last = copied;
          break;
        }
      }
    }
    if (!last) {
      // Last look with the tab on screen before giving up.
      await bringForward(tabId);
      await sleep(5000);
      const r = await readNow().catch(() => null);
      if (r?.text && r.text !== before.text) last = r.text;
      if (r) lastCount = r.count;
      if (!last && lastCount > before.count) last = await copyAnswer();
    }
    // The page shows the answer in a way that is not the JSON itself (Gemini's "Tree" view,
    // rendered text): the answer's Copy button gives the JSON as the AI wrote it.
    if (last && lastCount > before.count && !parsesAsJSON(last)) {
      await report({ step: `Reading ${site.label}'s answer with its Copy button…` });
      const copied = await copyAnswer();
      if (parsesAsJSON(copied) || (/"\s*:/.test(copied) && !/"\s*:/.test(last))) last = copied;
    }
    if (!last) throw new Error(`Could not read ${site.label}'s answer within ${Math.round(timeoutMs / 1000)} s. If the answer is there in the ${site.label} tab, copy it and click "Paste answer".`);
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    await report({ state: 'done', text: last, chatUrl: tab?.url || null });
  } catch (e) {
    if (e.login && tabId) await focusTab(tabId);
    const tab = tabId ? await chrome.tabs.get(tabId).catch(() => null) : null;
    await report({ state: 'error', error: String(e.message || e).split('\n')[0], chatUrl: tab?.url || null });
  } finally {
    running.delete(job.id);
    setStatus();
    giveFocusBack();
  }
}

// ---------------------------------------------------------------- Google-dork research
// Runs in the page: organic results of a Google results page.
function serpExtract() {
  const out = [];
  for (const h3 of document.querySelectorAll('#search a h3, #rso a h3')) {
    const a = h3.closest('a');
    if (!a?.href || !/^https?:/.test(a.href)) continue;
    let host = '';
    try {
      host = new URL(a.href).hostname;
    } catch {
      continue;
    }
    if (/(^|\.)google\./.test(host) || out.some((x) => x.url === a.href)) continue;
    const box = h3.closest('div.g, div.MjjYud, div[data-hveid]') || a.parentElement?.parentElement;
    const snippet = box?.querySelector('.VwiC3b, [data-sncf="1"], .IsZvec')?.innerText || '';
    out.push({ title: h3.innerText.trim(), url: a.href, host, snippet: snippet.trim().slice(0, 300) });
  }
  const captcha = /\/sorry\//.test(location.pathname) || Boolean(document.querySelector('#captcha-form, form[action*="sorry"], iframe[src*="recaptcha"]'));
  return { items: out.slice(0, 10), captcha };
}

// Runs in the page: the readable text of an article / notes page.
function pageText() {
  if (document.contentType === 'application/pdf' || document.querySelector('embed[type="application/pdf"]')) return { pdf: true };
  const root = document.querySelector('article, main, [role="main"], .post-content, .entry-content, #content') || document.body;
  const clone = root.cloneNode(true);
  clone.querySelectorAll('script,style,noscript,nav,header,footer,aside,form,iframe,button,svg,[aria-hidden="true"],[class*="advert"],[id*="advert"],[class*="cookie"]').forEach((e) => e.remove());
  clone.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,br,table,section').forEach((e) => e.append('\n'));
  const text = (clone.textContent || '').replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*(\n\s*)+/g, '\n\n').trim();
  return { title: document.title, text: text.slice(0, 15000) };
}

const SKIP_HOSTS = /(^|\.)(youtube\.com|youtu\.be|facebook\.com|instagram\.com|twitter\.com|x\.com|pinterest\.[a-z.]+|linkedin\.com|play\.google\.com|apps\.apple\.com|t\.me|telegram\.me)$/i;

async function runIn(tabId, func) {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func });
  return r?.result;
}

async function runResearch(job, report, st) {
  const check = () => {
    if (st.cancelled) throw new Error('Cancelled.');
  };
  let tabId = null;
  try {
    setStatus();
    const queries = (job.queries || []).map(String).filter(Boolean).slice(0, 12);
    const perQuery = Math.min(Math.max(Number(job.perQuery) || 3, 1), 6);
    const maxPages = Math.min(Math.max(Number(job.maxPages) || 8, 1), 20);
    job = { ...job, queries, perQuery, maxPages };
    const results = [];
    const chosen = new Set();
    for (const [qi, q] of job.queries.entries()) {
      check();
      await report({ step: `Google ${qi + 1}/${job.queries.length}: ${q}`, results });
      const url = `https://www.google.com/search?q=${encodeURIComponent(q)}&hl=en&num=10`;
      if (tabId && (await chrome.tabs.get(tabId).catch(() => null))) await chrome.tabs.update(tabId, { url, active: true });
      else tabId = await aiWindowTab(url);
      await waitLoaded(tabId, 30_000).catch(() => {});
      await sleep(800);
      let serp = await runIn(tabId, serpExtract).catch(() => null);
      if (serp?.captcha) {
        await focusTab(tabId);
        await report({ step: 'Google asks to confirm you are human — please solve it in the Chrome tab; the search continues by itself.' });
        for (let i = 0; i < 90 && serp?.captcha; i++) {
          check();
          await sleep(2000);
          serp = await runIn(tabId, serpExtract).catch(() => null);
        }
        if (serp?.captcha) throw new Error('Google kept asking for a captcha.');
      }
      const items = (serp?.items || []).map((it) => ({ ...it, picked: false }));
      let n = 0;
      for (const it of items) {
        if (n >= job.perQuery || SKIP_HOSTS.test(it.host) || chosen.has(it.url)) continue;
        it.picked = true;
        chosen.add(it.url);
        n++;
      }
      results.push({ query: q, items });
      await sleep(1500 + Math.random() * 2500); // be gentle with Google
    }

    const toRead = results.flatMap((r) => r.items.filter((i) => i.picked)).slice(0, job.maxPages + 6);
    const pages = [];
    const pdfs = [];
    for (const [i, it] of toRead.entries()) {
      check();
      if (/\.pdf($|[?#])/i.test(it.url)) {
        pdfs.push(it.url);
        continue;
      }
      if (pages.length >= job.maxPages) continue;
      await report({ step: `Reading page ${i + 1}/${toRead.length}: ${it.title}`, results });
      await chrome.tabs.update(tabId, { url: it.url, active: true });
      await waitLoaded(tabId, 25_000).catch(() => {});
      await sleep(1500);
      const r = await runIn(tabId, pageText).catch(() => null);
      if (r?.pdf) pdfs.push(it.url);
      else if (r?.text?.length > 300) pages.push({ url: it.url, title: r.title || it.title, text: r.text });
    }
    await report({ state: 'done', results, pages, pdfs });
  } catch (e) {
    await report({ state: 'error', error: String(e.message || e) });
  } finally {
    running.delete(job.id);
    setStatus();
  }
}

// ---------------------------------------------------------------- inspect (fixing selectors)
async function inspectTab(cmd) {
  const { site, provider, find } = cmd;
  if (!site?.hosts?.every((h) => AI_HOSTS.some((a) => h === a || h.endsWith('.' + a)))) return { open: false, error: 'Not an AI chat site.' };
  let tabId = null;
  const { siteTabs = {} } = await chrome.storage.session.get('siteTabs');
  if (siteTabs[provider] && (await chrome.tabs.get(siteTabs[provider]).catch(() => null))) tabId = siteTabs[provider];
  if (!tabId) {
    const tab = (await chrome.tabs.query({})).reverse().find((t) => {
      try {
        const host = new URL(t.url).hostname;
        return site.hosts.some((h) => host === h || host.endsWith('.' + h));
      } catch {
        return false;
      }
    });
    tabId = tab?.id ?? null;
  }
  try {
    return tabId ? await act(tabId, 'inspect', site, find || '') : { open: false };
  } catch (e) {
    return { open: true, error: e.message };
  }
}
