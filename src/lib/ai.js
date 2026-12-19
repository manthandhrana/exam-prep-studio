// Runs a prompt in an AI chat website through the browser bridge (Chrome remote
// debugging): opens a new chat (or your existing chat link), types the prompt,
// waits for the answer and returns its text. No API keys involved.
import { api } from '@/lib/api.js';
import { manualText } from '@/lib/prompts.js';
import { isTruncatedJSON } from '@/lib/json.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {string} site   'openai' | 'anthropic' | 'gemini' | 'deepseek' | 'copilot' | 'perplexity'
 * @param {object} req    { system, prompt, attachment?, chatUrl?, raw? }  raw = send prompt as-is
 * @param {object} opt    { onProgress?(info), signal? }
 * @returns {Promise<{text, chatUrl, warning?}>}
 */
export async function runOnSite(site, req, opt = {}) {
  const { job } = await api.bridgeRun({
    provider: site,
    prompt: req.raw ? req.prompt : manualText(req),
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
    opt.onProgress?.({ step: cur.step, chars: cur.chars });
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
 * Run a prompt and parse the answer. When the JSON cannot be read, ask the SAME chat once:
 * to continue (answer was cut off) or to resend it inside a code block (page mangled it).
 */
export async function runAndParse(site, req, parse, opt = {}) {
  const out = await runOnSite(site, req, opt);
  try {
    return { ...out, data: parse(out.text) };
  } catch (e) {
    if (!out.chatUrl || opt.signal?.aborted) throw Object.assign(e, { parseError: true, text: out.text, chatUrl: out.chatUrl });
    const cut = isTruncatedJSON(out.text);
    opt.onProgress?.({ step: cut ? 'Answer was cut off — asking the AI to continue…' : 'Answer was not clean JSON — asking for it again in a code block…' });
    const again = await runOnSite(site, { raw: true, prompt: cut ? CONTINUE_PROMPT : REFORMAT_PROMPT, chatUrl: out.chatUrl }, opt);
    const text = cut ? joinContinuation(out.text, again.text) : again.text;
    try {
      return { ...again, text, data: parse(text) };
    } catch (e2) {
      throw Object.assign(e2, { parseError: true, text, chatUrl: again.chatUrl || out.chatUrl });
    }
  }
}
