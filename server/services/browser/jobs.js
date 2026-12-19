// Runs prompts inside AI chat tabs (ChatGPT / Claude / Gemini / DeepSeek / Copilot /
// Perplexity) and reads the answer back — through the Chrome extension (default) or
// Chrome remote debugging (CHROME_MODE=app|your|auto).
// One job at a time per site (different sites run in parallel); the app polls job status.
import { SITES, siteForUrl } from '@server/services/browser/sites.js';
import { getContext, chromeMode, ensureUserChrome } from '@server/services/browser/chrome.js';
import { extConnected, sendToExtension, extRequest, EXTENSION_DIR } from '@server/services/browser/extension.js';
import { pdfText, bundlePages } from '@server/services/research.js';

const jobs = new Map();
const queues = {};
const tabs = {};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newId = () => 'j_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const LOGIN_URL = /(sign[_-]?in|log[_-]?in|signup|sign[_-]?up|\/auth|accounts\.google)/i;

function publicJob(j) {
  const { _opts, _ext, ...rest } = j;
  return rest;
}

export function getJob(id) {
  const j = jobs.get(id);
  return j ? publicJob(j) : null;
}

export function cancelJob(id) {
  const j = jobs.get(id);
  if (j && !['done', 'error'].includes(j.state)) j.cancelled = true;
  return j ? publicJob(j) : null;
}

export function createJob(opts) {
  const provider = (opts.chatUrl && siteForUrl(opts.chatUrl)) || opts.provider;
  if (!SITES[provider]) throw Object.assign(new Error(`Unknown site "${opts.provider}"`), { status: 400 });
  const job = {
    id: newId(),
    provider,
    site: SITES[provider].label,
    state: 'queued',
    step: 'Waiting for the previous job on this site…',
    text: '',
    chars: 0,
    chatUrl: null,
    error: null,
    createdAt: Date.now(),
    _opts: { ...opts, provider },
  };
  jobs.set(job.id, job);
  queues[provider] = (queues[provider] || Promise.resolve()).then(() => run(job)).catch(() => {});
  for (const [id, j] of jobs) if (Date.now() - j.createdAt > 3_600_000) jobs.delete(id);
  return publicJob(job);
}

// page.evaluate that survives the page navigating underneath it (redirects, popups).
async function safeEval(page, fn, arg, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      return await page.evaluate(fn, arg);
    } catch (e) {
      if (i >= tries || !/context was destroyed|navigation|Target closed|detached/i.test(e.message)) throw e;
      await page.waitForLoadState('domcontentloaded').catch(() => {});
      await sleep(1000);
    }
  }
}

async function firstVisible(page, selectors, timeout = 0) {
  const deadline = Date.now() + timeout;
  do {
    for (const sel of selectors || []) {
      const loc = page.locator(sel).last();
      if ((await loc.count().catch(() => 0)) && (await loc.isVisible().catch(() => false))) return loc;
    }
    if (timeout) await sleep(500);
  } while (Date.now() < deadline);
  return null;
}

async function anyVisible(page, selectors) {
  for (const sel of selectors || []) {
    if (await page.locator(sel).first().isVisible().catch(() => false)) return true;
  }
  return false;
}

// Runs inside the page: read the latest AI answer.
function readLatest({ sels, streamingSel }) {
  let els = [];
  for (const s of sels) {
    els = [...document.querySelectorAll(s)];
    if (els.length) break;
  }
  const el = els[els.length - 1];
  let text = '';
  if (el) {
    // A code block is copied verbatim — prefer it (it holds the JSON).
    const codes = [...el.querySelectorAll('pre code, pre')].map((c) => c.textContent || '').filter((t) => t.includes('{'));
    if (codes.length) text = codes.sort((a, b) => b.length - a.length)[0];
    else {
      // Rendered answer → text close to what the AI typed: math back to $LaTeX$, bold back
      // to **…**, screen-reader labels and buttons dropped. (Same as extension/background.js.)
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
          const d = /display|block/.test(cls) ? '$$' : '$';
          out += d + n.getAttribute('data-math') + d;
          return;
        }
        if (/(^|\s)katex(-display)?(\s|$)/.test(cls)) {
          const tex = n.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
          if (tex != null) {
            const d = /katex-display/.test(cls) ? '$$' : '$';
            out += d + tex.trim() + d;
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
      walk(el);
      text = out.replace(/\n{3,}/g, '\n\n').replace(/^\s*[\w .-]{2,20} (said|responded):\s*/, '');
    }
  }
  return { count: els.length, text: text.trim(), streaming: streamingSel ? Boolean(document.querySelector(streamingSel)) : false };
}

async function typePrompt(page, input, prompt) {
  const tag = await input.evaluate((el) => el.tagName);
  if (tag === 'TEXTAREA' || tag === 'INPUT') {
    await input.fill(prompt);
    return;
  }
  await input.click();
  // Rich editors (ProseMirror / Quill / Lexical) accept a synthetic paste much faster than typing.
  await input.evaluate((el, text) => {
    el.focus();
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, prompt);
  await sleep(700);
  const len = await input.evaluate((el) => (el.innerText || '').trim().length);
  if (len < Math.min(40, prompt.length / 2)) await page.keyboard.insertText(prompt);
}

async function submit(page, site) {
  const sendBtn = await firstVisible(page, site.send);
  if (sendBtn && (await sendBtn.isEnabled().catch(() => false))) {
    await sendBtn.click().catch(() => page.keyboard.press('Enter'));
  } else {
    await page.keyboard.press('Enter');
  }
}

function notLoggedIn(site) {
  return Object.assign(
    new Error(`Not logged in to ${site.label}. Log in once in the Chrome window the app opened (that tab is in front now), then click Retry.`),
    { login: true }
  );
}

// ---------------------------------------------------------------- extension mode
export const EXT_MISSING = `The "Exam Prep Studio – AI bridge" extension is not connected. One-time setup in your Chrome: open chrome://extensions → switch on "Developer mode" → "Load unpacked" → choose the folder ${EXTENSION_DIR}`;

async function ensureExtension(job) {
  if (extConnected()) return;
  job.step = 'Starting Chrome…';
  await ensureUserChrome();
  job.step = 'Waiting for the Exam Prep extension in Chrome…';
  for (let i = 0; i < 40 && !extConnected(); i++) {
    if (job.cancelled) throw new Error('Cancelled.');
    await sleep(1000);
  }
  if (!extConnected()) throw new Error(EXT_MISSING);
}

/**
 * Hand a command to the extension and wait until it reports done/error. Re-sends when it
 * is not picked up; fails when the extension goes quiet. deferDone: resolve with the final
 * report but leave the job running (the server still has work to do).
 */
function deliverToExtension(job, cmd, { deferDone = false } = {}) {
  return new Promise((resolve, reject) => {
    const x = { resolve, acked: false, finished: false, sends: 0, sentAt: 0, lastUpdate: Date.now(), deferDone };
    job._ext = x;
    const deliver = () => {
      x.sends++;
      x.sentAt = Date.now();
      sendToExtension(cmd);
    };
    const fail = (msg) => {
      x.finished = true;
      clearInterval(x.timer);
      reject(new Error(msg));
    };
    deliver();
    x.timer = setInterval(() => {
      if (x.finished) return clearInterval(x.timer);
      if (!x.acked) {
        if (job.cancelled) return fail('Cancelled.');
        if (Date.now() - x.sentAt > 15_000) {
          if (x.sends < 3) deliver();
          else fail('The Chrome extension did not pick up the job. Is Chrome open and the extension switched on?');
        }
      } else if (Date.now() - x.lastUpdate > 180_000) {
        fail('Lost contact with the Chrome extension (no update for 3 minutes).');
      }
    }, 2000);
  });
}

async function runExt(job) {
  const o = job._opts;
  const site = SITES[job.provider];
  try {
    job.state = 'running';
    await ensureExtension(job);
    job.step = `Sending to ${site.label} in your Chrome…`;
    const { fileInput, input, send, stop, response, streaming, label, newChatUrl, hosts } = site;
    const cmd = {
      type: 'job',
      job: {
        id: job.id,
        provider: job.provider,
        site: { label, newChatUrl, hosts, input, send, stop, response, streaming: streaming || null, fileInput },
        prompt: o.prompt,
        chatUrl: o.chatUrl || null,
        attachment: o.attachment || null,
        timeoutSec: Number(o.timeoutSec) || 600,
      },
    };
    await deliverToExtension(job, cmd);
  } catch (e) {
    job.state = 'error';
    job.error = e.message.split('\n')[0];
    job.step = 'Failed';
  } finally {
    job.finishedAt = Date.now();
  }
}

/** POST /ext/update from the extension: progress, final text or error. */
export function applyExtUpdate(body) {
  const job = jobs.get(body?.id);
  const x = job?._ext;
  if (!job || !x || x.finished) return { cancelled: true };
  x.acked = true;
  x.lastUpdate = Date.now();
  if (body.step) job.step = String(body.step);
  if (typeof body.text === 'string') {
    job.text = body.text;
    job.chars = body.text.length;
  }
  if (Array.isArray(body.results)) job.results = body.results;
  if (body.chatUrl) job.chatUrl = String(body.chatUrl);
  if (body.warning) job.warning = String(body.warning);
  if (body.state === 'done' || body.state === 'error') {
    x.finished = true;
    clearInterval(x.timer);
    if (body.state === 'done' && x.deferDone) {
      x.resolve(body); // the server finishes the job itself
    } else {
      job.state = body.state;
      job.step = body.state === 'done' ? 'Done' : 'Failed';
      if (body.state === 'error') job.error = String(body.error || 'Failed in the browser.');
      x.resolve(body);
    }
  }
  return { cancelled: Boolean(job.cancelled) };
}

// ---------------------------------------------------------------- Google-dork research
/** Research job: Google searches + page reading in your Chrome (extension), PDFs on the server. */
export function createResearchJob(opts) {
  const job = {
    id: newId(),
    provider: 'research',
    site: 'Google',
    state: 'queued',
    step: 'Waiting…',
    text: '',
    chars: 0,
    results: [],
    pages: [],
    error: null,
    createdAt: Date.now(),
    _opts: opts,
  };
  jobs.set(job.id, job);
  queues.research = (queues.research || Promise.resolve()).then(() => runResearch(job)).catch(() => {});
  return publicJob(job);
}

async function runResearch(job) {
  const o = job._opts;
  try {
    job.state = 'running';
    if (chromeMode() !== 'extension') throw new Error('Web research runs through the Chrome extension: set CHROME_MODE=extension in .env.');
    await ensureExtension(job);
    job.step = 'Searching Google in your Chrome…';
    const body = await deliverToExtension(
      job,
      { type: 'research', job: { id: job.id, queries: o.queries, perQuery: o.perQuery, maxPages: o.maxPages } },
      { deferDone: true }
    );
    const pages = (body.pages || []).filter((p) => p?.text);
    const pdfs = (body.pdfs || []).slice(0, Number(o.maxPdfs) || 5);
    for (const [i, url] of pdfs.entries()) {
      if (job.cancelled) break;
      job.step = `Reading PDF ${i + 1}/${pdfs.length}: ${decodeURIComponent(url.split('/').pop() || url).slice(0, 60)}`;
      try {
        const text = await pdfText(url);
        if (text.length > 300) pages.push({ url, title: decodeURIComponent(url.split('/').pop() || url), text, pdf: true });
      } catch {
        /* unreadable / scanned PDF — skip */
      }
    }
    job.results = body.results || [];
    job.pages = pages.map((p) => ({ url: p.url, title: p.title, chars: p.text.length, pdf: Boolean(p.pdf) }));
    job.text = bundlePages(pages);
    job.chars = job.text.length;
    if (!pages.length) throw new Error('No readable pages were found. Try other search queries.');
    job.state = 'done';
    job.step = `Done — ${pages.length} pages read`;
  } catch (e) {
    job.state = 'error';
    job.error = e.message.split('\n')[0];
    job.step = 'Failed';
  } finally {
    job.finishedAt = Date.now();
  }
}

// ---------------------------------------------------------------- remote-debugging mode
async function run(job) {
  if (chromeMode() === 'extension') return runExt(job);
  const o = job._opts;
  const site = SITES[job.provider];
  const timeoutMs = (Number(o.timeoutSec) || 600) * 1000;
  const check = () => {
    if (job.cancelled) throw new Error('Cancelled.');
  };
  let page;
  try {
    job.state = 'running';
    job.step = 'Connecting to Chrome…';
    const ctx = await getContext();
    check();

    page = tabs[job.provider];
    if (!page || page.isClosed()) {
      page = await ctx.newPage();
      tabs[job.provider] = page;
    }
    const target = o.chatUrl || site.newChatUrl;
    job.step = `Opening ${o.chatUrl ? 'your chat' : 'a new chat'} on ${site.label}…`;
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await sleep(1500);
    if (LOGIN_URL.test(page.url())) throw notLoggedIn(site);

    let input = await firstVisible(page, site.input, 45_000);
    if (!input) {
      if (LOGIN_URL.test(page.url())) throw notLoggedIn(site);
      throw new Error(`Could not find the message box on ${site.label}. Are you logged in there? Is a popup covering it? (Selectors: server/services/browser/sites.js)`);
    }
    if (o.chatUrl) await sleep(3000); // let the old conversation finish loading
    check();

    const before = await safeEval(page, readLatest, { sels: site.response, streamingSel: site.streaming });

    if (o.attachment?.base64) {
      job.step = 'Uploading PDF…';
      const fileInput = page.locator(site.fileInput.join(', ')).first();
      if (await fileInput.count()) {
        await fileInput.setInputFiles({
          name: o.attachment.name || 'syllabus.pdf',
          mimeType: o.attachment.mime || 'application/pdf',
          buffer: Buffer.from(o.attachment.base64, 'base64'),
        });
        await sleep(8000);
      } else {
        job.warning = 'Could not attach the PDF on this site; sent the text prompt only.';
      }
    }

    job.step = 'Typing the prompt…';
    await typePrompt(page, input, o.prompt);
    await sleep(800);
    check();

    job.step = 'Sending…';
    await submit(page, site);

    job.step = `Waiting for ${site.label} to answer…`;
    const sentAt = Date.now();
    let last = '';
    let stableSince = Date.now();
    let started = false;
    let resends = 0;
    while (Date.now() - sentAt < timeoutMs) {
      await sleep(1000);
      check();
      let now;
      try {
        now = await safeEval(page, readLatest, { sels: site.response, streamingSel: site.streaming });
      } catch {
        continue; // page busy / navigating — try again next tick
      }
      const busy = now.streaming || (await anyVisible(page, site.stop));
      if (!started) {
        started = busy || now.count > before.count || (now.text && now.text !== before.text);
        if (!started) {
          if (LOGIN_URL.test(page.url())) throw notLoggedIn(site);
          // The prompt may still be sitting in the box (popup, redirect): send it again.
          if (resends < 2 && Date.now() - sentAt > 12_000 * (resends + 1)) {
            resends++;
            input = (await firstVisible(page, site.input)) || input;
            const stillThere = await input.evaluate((el) => (el.value || el.innerText || '').trim().length).catch(() => 0);
            if (stillThere) {
              await input.click().catch(() => {});
              await submit(page, site);
            }
          }
          continue;
        }
        stableSince = Date.now();
      }
      if (now.text !== last) {
        last = now.text;
        stableSince = Date.now();
        job.text = last;
        job.chars = last.length;
        job.step = `${site.label} is writing… ${last.length.toLocaleString()} characters`;
      }
      const stableMs = Date.now() - stableSince;
      if (last && !busy && stableMs >= 3500) break;
      if (last && stableMs >= 25_000) break; // safety net when the site has no stop button
    }
    if (!last) throw new Error(`${site.label} did not answer within ${Math.round(timeoutMs / 1000)} s.`);
    job.text = last;
    job.chars = last.length;
    job.chatUrl = page.url();
    job.state = 'done';
    job.step = 'Done';
  } catch (e) {
    if (e.login && page) await page.bringToFront().catch(() => {});
    job.state = 'error';
    job.error = e.message.split('\n')[0];
    job.step = 'Failed';
    if (page && !page.isClosed()) job.chatUrl = page.url();
  } finally {
    job.finishedAt = Date.now();
  }
}

/**
 * Diagnose a site: what the selectors in sites.js match on the live tab, the tail of the
 * page text, and (with `find`) the element chain around a piece of text.
 * GET /api/bridge/inspect/:site?find=...
 */
export async function inspectSite(provider, find = '') {
  const site = SITES[provider];
  if (!site) throw Object.assign(new Error('Unknown site'), { status: 400 });
  if (chromeMode() === 'extension') {
    if (!extConnected()) throw Object.assign(new Error(EXT_MISSING), { status: 409 });
    return extRequest({ type: 'inspect', provider, site, find });
  }
  const ctx = await getContext();
  const page =
    (tabs[provider] && !tabs[provider].isClosed() && tabs[provider]) ||
    ctx.pages().filter((p) => siteForUrl(p.url()) === provider).pop();
  if (!page) return { open: false };
  return safeEval(
    page,
    ([s, needle]) => {
      const chain = [];
      if (needle) {
        const all = [...document.querySelectorAll('body *')].filter((e) => (e.innerText || '').includes(needle));
        let el = all[all.length - 1];
        for (let i = 0; el && i < 14; i++, el = el.parentElement) {
          chain.push(el.tagName.toLowerCase() + [...el.attributes].map((a) => `[${a.name}="${String(a.value).slice(0, 80)}"]`).join(''));
        }
      }
      const count = (sels) => Object.fromEntries((sels || []).map((q) => [q, document.querySelectorAll(q).length]));
      return {
        open: true,
        url: location.href,
        input: count(s.input),
        response: count(s.response),
        stop: count(s.stop),
        send: count(s.send),
        tail: document.body.innerText.slice(-1500),
        chain,
      };
    },
    [site, find]
  );
}
