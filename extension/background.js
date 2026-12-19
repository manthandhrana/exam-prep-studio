// Exam Prep Studio – AI bridge (Chrome extension, service worker).
//
// Talks to the app server on this PC (default http://localhost:8787) by long-polling
// /api/bridge/ext/poll. For each job it opens the AI chat site in THIS Chrome (your own
// profile, so you are already logged in), types the prompt, sends it, watches the answer
// and reports it back. No remote debugging is used, so Chrome never shows the
// "Allow remote debugging?" prompt.
const VERSION = chrome.runtime.getManifest().version;
const DEFAULT_SERVER = 'http://localhost:8787';
const LOGIN_URL = /(sign[_-]?in|log[_-]?in|signup|sign[_-]?up|\/auth|accounts\.google)/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = new Map(); // jobId -> { cancelled }
const seen = new Set(); // job ids already handled (the server may resend)
let loopRunning = false;

async function serverBase() {
  const { server } = await chrome.storage.local.get('server');
  return (server || DEFAULT_SERVER).replace(/\/+$/, '');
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

async function setStatus(connected, error = '') {
  await chrome.storage.session.set({ status: { connected, error, at: Date.now(), busy: running.size } }).catch(() => {});
  await chrome.action.setBadgeText({ text: connected ? (running.size ? String(running.size) : '') : '!' }).catch(() => {});
  await chrome.action.setBadgeBackgroundColor({ color: connected ? '#1d4ed8' : '#dc2626' }).catch(() => {});
}

// ---------------------------------------------------------------- main loop
async function loop() {
  if (loopRunning) return;
  loopRunning = true;
  try {
    for (;;) {
      await chrome.runtime.getPlatformInfo(); // any extension API call keeps the service worker alive
      let cmd;
      try {
        cmd = await api(`/poll?v=${VERSION}&busy=${running.size}`);
        await setStatus(true);
      } catch (e) {
        await setStatus(false, `Cannot reach Exam Prep Studio at ${await serverBase()} (${e.message}). Is "npm run dev" running?`);
        await sleep(3000);
        continue;
      }
      if (!cmd?.type) continue;
      if (cmd.type === 'job') runJob(cmd.job);
      else if (cmd.type === 'research') runResearch(cmd.job);
      else if (cmd.type === 'inspect') inspect(cmd).catch(() => {});
      else if (cmd.type === 'open') openUrls(cmd.urls || []).catch(() => {});
    }
  } finally {
    loopRunning = false;
  }
}

chrome.runtime.onStartup.addListener(loop);
chrome.runtime.onInstalled.addListener(loop);
chrome.alarms.create('exam-prep-keepalive', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(loop);
chrome.runtime.onMessage.addListener((msg) => {
  if (msg === 'wake') loop();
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
      for (const c of n.childNodes) walk(c);
      out += wrap;
      if (block) nl();
    };
    walk(root);
    return out.replace(/\n{3,}/g, '\n\n');
  };
  const inputText = (el) => (el ? (isField(el) ? el.value : el.innerText) || '' : '');

  if (action === 'probe') return { input: Boolean(getInput()), url: location.href };

  if (action === 'read') {
    let els = [];
    for (const s of site.response || []) {
      els = all(s);
      if (els.length) break;
    }
    const el = els[els.length - 1];
    let text = '';
    if (el) {
      // A code block is copied verbatim — prefer it (it holds the JSON).
      const codes = [...el.querySelectorAll('pre code, pre')].map((c) => c.textContent || '').filter((t) => t.includes('{'));
      if (codes.length) text = codes.sort((a, b) => b.length - a.length)[0];
      else {
        text = domToText(el);
        text = text.replace(/^\s*[\w .-]{2,20} (said|responded):\s*/, '');
      }
    }
    const streaming = site.streaming ? Boolean(document.querySelector(site.streaming)) : false;
    return {
      count: els.length,
      text: text.trim(),
      busy: streaming || Boolean(lastVisible(site.stop)),
      inputLen: inputText(getInput()).trim().length,
      url: location.href,
    };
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
        const cands = [...box.querySelectorAll('button, [role="button"]')].filter((b) => isVisible(b) && !b.disabled && b.getAttribute('aria-disabled') !== 'true');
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

async function openUrls(urls) {
  for (const [i, url] of urls.entries()) await chrome.tabs.create({ url, active: i === 0 });
}

function loginError(site) {
  return Object.assign(new Error(`Not logged in to ${site.label}. Log in once in the tab that is now in front, then click Retry.`), { login: true });
}

// ---------------------------------------------------------------- one job
async function typeInto(tabId, site, text) {
  await act(tabId, 'type', site, text);
  await sleep(700);
  const r = await act(tabId, 'read', site);
  if ((r?.inputLen || 0) < Math.min(40, text.length / 2)) {
    await act(tabId, 'paste', site, text);
    await sleep(700);
  }
}

async function runJob(job) {
  if (!job?.id || seen.has(job.id)) return;
  seen.add(job.id);
  if (seen.size > 500) seen.delete(seen.values().next().value);
  const st = { cancelled: false };
  running.set(job.id, st);
  setStatus(true);
  const site = job.site;
  let tabId = null;

  const report = async (patch) => {
    try {
      const r = await api('/update', { id: job.id, ...patch });
      if (r?.cancelled) st.cancelled = true;
    } catch {
      /* server restarting — the next report will get through */
    }
  };
  const check = () => {
    if (st.cancelled) throw new Error('Cancelled.');
  };

  try {
    await report({ step: `Opening ${job.chatUrl ? 'your chat' : 'a new chat'} on ${site.label}…` });
    check();
    tabId = await openTab(job);
    await waitLoaded(tabId);
    await sleep(1500);
    if (LOGIN_URL.test((await chrome.tabs.get(tabId)).url || '')) throw loginError(site);

    let probe = null;
    for (const until = Date.now() + 45_000; Date.now() < until; ) {
      check();
      probe = await act(tabId, 'probe', site).catch(() => null);
      if (probe?.input) break;
      await sleep(700);
    }
    if (!probe?.input) {
      if (LOGIN_URL.test((await chrome.tabs.get(tabId)).url || '')) throw loginError(site);
      throw new Error(`Could not find the message box on ${site.label}. Are you logged in there? Is a popup covering it?`);
    }
    if (job.chatUrl) await sleep(3000); // let the old conversation finish loading
    await chrome.tabs.update(tabId, { active: true }).catch(() => {});
    const before = (await act(tabId, 'read', site)) || { count: 0, text: '' };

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
    while (Date.now() - sentAt < timeoutMs) {
      await sleep(1000);
      check();
      const now = await act(tabId, 'read', site).catch(() => null);
      if (!now) continue;
      if (!started) {
        started = now.busy || now.count > before.count || Boolean(now.text && now.text !== before.text);
        if (!started) {
          if (LOGIN_URL.test(now.url)) throw loginError(site);
          // The prompt is still sitting in the box (popup, redirect, Enter ignored): send it again.
          if (resends < 3 && now.inputLen > 0 && Date.now() - sentAt > 10_000 * (resends + 1)) {
            resends++;
            await act(tabId, 'submit', site, { nearby: resends > 1 || !site.send?.length }).catch(() => {});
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
        await report({ step: `${site.label} is writing… ${last.length.toLocaleString()} characters`, text: last });
      }
      const stableMs = Date.now() - stableSince;
      if (last && !now.busy && stableMs >= 3500) break;
      // A tab in the background may stop painting: bring it to the front of the AI window now and then.
      if (now.busy && stableMs >= 8000 && Date.now() - nudgedAt > 15_000) {
        nudgedAt = Date.now();
        await chrome.tabs.update(tabId, { active: true }).catch(() => {});
      }
      if (last && stableMs >= 120_000) break; // stuck "busy" indicator
    }
    if (!last) throw new Error(`${site.label} did not answer within ${Math.round(timeoutMs / 1000)} s.`);
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    await report({ state: 'done', text: last, chatUrl: tab?.url || null });
  } catch (e) {
    if (e.login && tabId) await focusTab(tabId);
    const tab = tabId ? await chrome.tabs.get(tabId).catch(() => null) : null;
    await report({ state: 'error', error: String(e.message || e).split('\n')[0], chatUrl: tab?.url || null });
  } finally {
    running.delete(job.id);
    setStatus(true);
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

async function runResearch(job) {
  if (!job?.id || seen.has(job.id)) return;
  seen.add(job.id);
  const st = { cancelled: false };
  running.set(job.id, st);
  setStatus(true);
  const report = async (patch) => {
    try {
      const r = await api('/update', { id: job.id, ...patch });
      if (r?.cancelled) st.cancelled = true;
    } catch {
      /* ignore */
    }
  };
  const check = () => {
    if (st.cancelled) throw new Error('Cancelled.');
  };
  let tabId = null;
  try {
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
    setStatus(true);
  }
}

// ---------------------------------------------------------------- inspect (fixing selectors)
async function inspect(cmd) {
  const { site, provider, find, reqId } = cmd;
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
  let result;
  try {
    result = tabId ? await act(tabId, 'inspect', site, find || '') : { open: false };
  } catch (e) {
    result = { open: true, error: e.message };
  }
  await api('/reply', { reqId, result });
}
