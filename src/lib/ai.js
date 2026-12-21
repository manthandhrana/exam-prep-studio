// Runs a prompt in an AI chat website in the user's own Chrome: opens a new chat (or
// your existing chat link), types the prompt, waits for the answer and returns its text.
// No API keys involved. Normally through the "Exam Prep Studio – AI bridge" extension,
// straight from this page; a developer's own server bridge is the fallback.
import { api } from '@/lib/api.js';
import { manualText } from '@/lib/prompts.js';
import { isTruncatedJSON } from '@/lib/json.js';
import { siteForUrl } from '@/lib/constants.js';
import { hasExtension, extRun, EXT_NEEDED } from '@/lib/extension.js';
import { startJob, guessLabel } from '@/lib/jobs.js';
import { SITES as SITE_DRIVERS } from '@server/services/browser/sites.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {string} site   'openai' | 'anthropic' | 'gemini' | 'deepseek' | 'copilot' | 'perplexity'
 * @param {object} req    { system, prompt, attachment?, chatUrl?, raw? }  raw = send prompt as-is
 * @param {object} opt    { onProgress?(info), signal?, label?, validate?(text) }
 *   label: what this prompt makes, shown in the "AI jobs" panel.
 *   validate: checks an answer pasted by hand in that panel (throws why it cannot be used).
 * @returns {Promise<{text, chatUrl, warning?, pasted?}>}
 */
export async function runOnSite(site, req, opt = {}) {
  const prompt = req.raw ? req.prompt : manualText(req);
  // Our own stop switch: the caller's signal, the panel's Stop button, or an answer pasted by hand.
  const inner = new AbortController();
  const outerAbort = () => inner.abort();
  if (opt.signal?.aborted) inner.abort();
  else opt.signal?.addEventListener('abort', outerAbort, { once: true });

  let usePasted;
  const pasted = new Promise((resolve) => (usePasted = resolve));
  const job = startJob({
    site: (req.chatUrl && siteForUrl(req.chatUrl)) || site,
    label: opt.label || guessLabel(prompt),
    prompt: req.attachment ? `${prompt}\n\n[A PDF is attached to this prompt: ${req.attachment.name || 'document.pdf'}]` : prompt,
    chatUrl: req.chatUrl,
    cancel: () => inner.abort(),
    paste: (text) => {
      if (!String(text || '').trim()) return 'Paste the answer first.';
      try {
        opt.validate?.(text);
      } catch (e) {
        return `This text cannot be used: ${e.message}`;
      }
      usePasted({ text, chatUrl: job.get().chatUrl, pasted: true });
      setTimeout(() => inner.abort()); // stop the automatic run (after the pasted answer won)
      return '';
    },
  });
  const sub = {
    ...opt,
    signal: inner.signal,
    prompt,
    onExtId: (extId) => job.update({ extId }),
    onProgress: (p) => {
      job.update({ step: p.step, chars: p.chars ?? job.get().chars, ...(p.chatUrl ? { chatUrl: p.chatUrl } : {}) });
      opt.onProgress?.(p);
    },
  };
  const run = runDirect(site, req, sub);
  run.catch(() => {}); // a pasted answer may win the race; the cancelled run is then ignored
  try {
    const out = await Promise.race([run, pasted]);
    job.end({ state: 'done', chars: (out.text || '').length, chatUrl: out.chatUrl || job.get().chatUrl, pasted: Boolean(out.pasted), step: '' });
    return out;
  } catch (e) {
    const stopped = inner.signal.aborted;
    if (opt.signal?.reason === 'pasted') job.end({ state: 'done', pasted: true, chars: 0, step: '' }); // pasted on the page itself
    else job.end({ state: stopped ? 'cancelled' : 'error', error: stopped ? 'Stopped.' : e.message, chatUrl: e.chatUrl || job.get().chatUrl });
    throw e;
  } finally {
    opt.signal?.removeEventListener('abort', outerAbort);
  }
}

async function runDirect(site, req, opt) {
  if (hasExtension()) return runInExtension(site, req, opt);
  try {
    return await runOnServer(site, req, opt);
  } catch (e) {
    // No extension and no server bridge (the hosted website): tell the user what to install.
    if (/bridge is off|Cannot reach|Unknown API route|HTTP 404/i.test(e.message)) throw new Error(EXT_NEEDED);
    throw e;
  }
}

async function runInExtension(site, req, opt) {
  if (req.chatUrl && !siteForUrl(req.chatUrl)) {
    throw new Error('That chat link is not from a supported AI site (ChatGPT, Claude, Gemini, DeepSeek, Copilot, Perplexity).');
  }
  const provider = (req.chatUrl && siteForUrl(req.chatUrl)) || site;
  const d = SITE_DRIVERS[provider];
  if (!d) throw new Error(`Unknown AI site "${site}".`);
  let chars = 0;
  let warning;
  const out = await extRun(
    {
      provider,
      site: {
        label: d.label,
        newChatUrl: d.newChatUrl,
        hosts: d.hosts,
        input: d.input,
        send: d.send,
        stop: d.stop,
        response: d.response,
        streaming: d.streaming || null,
        fileInput: d.fileInput,
        newChatButton: Boolean(d.newChatButton),
      },
      prompt: opt.prompt,
      chatUrl: req.chatUrl || null,
      attachment: req.attachment || null,
      timeoutSec: 600,
    },
    {
      signal: opt.signal,
      onId: opt.onExtId,
      onUpdate: (p) => {
        if (typeof p.text === 'string') chars = p.text.length;
        if (p.warning) warning = p.warning;
        if (p.step || p.chatUrl) opt.onProgress?.({ step: p.step, chars, chatUrl: p.chatUrl });
      },
    }
  );
  return { text: out.text, chatUrl: out.chatUrl, warning };
}

async function runOnServer(site, req, opt) {
  const { job } = await api.bridgeRun({
    provider: site,
    prompt: opt.prompt,
    chatUrl: req.chatUrl || undefined,
    attachment: req.attachment,
  });
  let cur = job;
  let failures = 0;
  while (true) {
    if (opt.signal?.aborted) {
      await api.bridgeCancel(cur.id).catch(() => {});
      throw new Error('Cancelled.');
    }
    await sleep(1500);
    try {
      cur = (await api.bridgeJob(cur.id)).job;
      failures = 0;
    } catch (e) {
      if (++failures > 5) throw e;
      continue;
    }
    opt.onProgress?.({ step: cur.step, chars: cur.chars, chatUrl: cur.chatUrl });
    if (cur.state === 'done') return { text: cur.text, chatUrl: cur.chatUrl, warning: cur.warning };
    if (cur.state === 'error') {
      const err = new Error(cur.error || 'Browser job failed.');
      err.chatUrl = cur.chatUrl;
      err.text = cur.text;
      throw err;
    }
  }
}

export const CONTINUE_PROMPT =
  'Your previous answer was cut off. Continue the JSON exactly from the character where you stopped. Do not repeat anything, do not restart, no commentary — only the remaining JSON text.';

export const REFORMAT_PROMPT =
  'Your last answer could not be read as JSON: it was not inside a code block, so the chat page turned it into formatted text and math. ' +
  'Send exactly the same JSON again inside ONE ```json code block. Write every LaTeX backslash doubled, e.g. "\\\\frac{a}{b}", "\\\\mu". No text before or after the code block.';

/** Join a cut-off answer with its continuation (removing code fences). */
export function joinContinuation(first, more) {
  const clean = (t) => String(t || '').replace(/```(?:json)?/g, '').trim();
  return clean(first) + clean(more);
}

/**
 * Run a prompt and parse the answer. When the JSON was cut off or cannot be read, ask the SAME
 * chat once: to continue (answer was cut off) or to resend it inside a code block (page mangled it).
 */
export async function runAndParse(site, req, parse, opt = {}) {
  const label = opt.label || guessLabel(req.raw ? req.prompt : manualText(req));
  const out = await runOnSite(site, req, { ...opt, label, validate: parse });
  // An answer pasted by hand was already checked: use it as it is.
  if (out.pasted) return { ...out, data: parse(out.text) };
  // A cut-off JSON can often be "repaired" into something readable, but then the rest of the
  // answer is silently lost: ask the same chat to continue instead.
  const cutOff = isTruncatedJSON(out.text);
  opt = { ...opt, label: `${label} — ${cutOff ? 'continuing the cut-off answer' : 'asking for clean JSON'}` };
  try {
    if (cutOff && out.chatUrl && !opt.signal?.aborted) throw new Error('The answer was cut off.');
    return { ...out, data: parse(out.text), ...(cutOff ? { warning: 'The answer was cut off; the part that arrived was kept.' } : {}) };
  } catch (e) {
    if (!out.chatUrl || opt.signal?.aborted) throw Object.assign(e, { parseError: true, text: out.text, chatUrl: out.chatUrl });
    const cut = cutOff || isTruncatedJSON(out.text);
    opt.onProgress?.({ step: cut ? 'Answer was cut off — asking the AI to continue…' : 'Answer was not clean JSON — asking for it again in a code block…' });
    // A long answer can be cut more than once: continue up to 3 times.
    let text = out.text;
    let again = out;
    for (let round = 1; round <= (cut ? 3 : 1); round++) {
      if (round > 1) opt.onProgress?.({ step: `Still cut off — asking the AI to continue (${round}/3)…` });
      again = await runOnSite(site, { raw: true, prompt: cut ? CONTINUE_PROMPT : REFORMAT_PROMPT, chatUrl: again.chatUrl || out.chatUrl }, opt);
      if (again.pasted) {
        // Pasted by hand: either the whole answer, or only the rest of it.
        try {
          return { ...again, data: parse(again.text) };
        } catch {
          text = cut ? joinContinuation(text, again.text) : again.text;
          break;
        }
      }
      text = cut ? joinContinuation(text, again.text) : again.text;
      if (!cut || !isTruncatedJSON(text)) break;
    }
    try {
      return { ...again, text, data: parse(text) };
    } catch (e2) {
      throw Object.assign(e2, { parseError: true, text, chatUrl: again.chatUrl || out.chatUrl });
    }
  }
}
