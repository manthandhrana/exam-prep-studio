// Runs many AI tasks over several chat sites in parallel (one worker per site).
// Each site keeps using the same chat for a few tasks (fewer new chats, and the AI
// remembers what it already wrote), then starts a fresh chat. A failed task goes
// back to the queue and is retried, preferably on another site.
import { runAndParse } from '@/lib/ai.js';

/**
 * @param {object} o
 * @param {Array<{id, label?, build: () => req, parse: (text) => data, exclude?: string}>} o.tasks
 * @param {string[]} o.sites
 * @param {object} o.stop          { stopped: boolean } — set to stop after the running tasks
 * @param {number} [o.chatReuse=4] tasks per chat before a new chat is opened
 * @param {number} [o.maxTries=3]
 * @param {(ev) => void} [o.onEvent] { type: 'start'|'progress'|'done'|'fail'|'site-down', site, task, ... }
 * @param {(result) => void} [o.onResult]  called after each successful task
 * @param {string} [o.name]        what the tasks make, for the "AI jobs" panel ("<name> · <task label>")
 * @returns {Promise<{results: Array<{task, site, data, chatUrl}>, failed: Array<{task, error}>}>}
 */
export async function runTasks({ tasks, sites, stop = {}, chatReuse = 4, maxTries = 3, onEvent, onResult, name = '' }) {
  const queue = tasks.map((t) => ({ task: t, tries: 0, lastSite: null }));
  const results = [];
  const failed = [];
  const down = new Set();
  const emit = (ev) => onEvent?.(ev);

  const pick = (site) => {
    // Prefer a task this site has not just failed on; never one excluded for it.
    const ok = (e) => e.task.exclude !== site || sites.filter((s) => !down.has(s)).length === 1;
    let i = queue.findIndex((e) => ok(e) && e.lastSite !== site);
    if (i < 0) i = queue.findIndex(ok);
    return i < 0 ? null : queue.splice(i, 1)[0];
  };

  async function worker(site) {
    let chatUrl = null;
    let uses = 0;
    let strikes = 0;
    while (!stop.stopped && !down.has(site)) {
      const entry = pick(site);
      if (!entry) return;
      const { task } = entry;
      entry.tries++;
      emit({ type: 'start', site, task });
      try {
        const req = await task.build();
        const reuse = Boolean(chatUrl) && uses < chatReuse;
        const out = await runAndParse(site, { ...req, chatUrl: reuse ? chatUrl : undefined }, task.parse, {
          label: [name, task.label].filter(Boolean).join(' · ') + (entry.tries > 1 ? ` (try ${entry.tries})` : ''),
          onProgress: (p) => emit({ type: 'progress', site, task, step: p.step, chars: p.chars }),
        });
        uses = reuse ? uses + 1 : 1;
        chatUrl = out.chatUrl || null;
        const data = out.data;
        strikes = 0;
        const r = { task, site, data, chatUrl: out.chatUrl };
        results.push(r);
        emit({ type: 'done', site, task });
        onResult?.(r);
      } catch (e) {
        chatUrl = null; // start clean next time
        uses = 0;
        if (e.message === 'Cancelled.') {
          // Stopped by you in the "AI jobs" panel: not retried.
          emit({ type: 'fail', site, task, error: 'Stopped by you.' });
          failed.push({ task, error: 'Stopped by you.' });
          continue;
        }
        const fatal = /not logged in|extension is not connected|not connected|Chrome not found|bridge not reachable|Failed to fetch/i.test(e.message);
        emit({ type: 'fail', site, task, error: e.message });
        entry.lastSite = site;
        if (entry.tries < maxTries) queue.push(entry);
        else failed.push({ task, error: e.message });
        if (fatal || ++strikes >= 3) {
          down.add(site);
          emit({ type: 'site-down', site, error: e.message });
          return;
        }
      }
    }
  }

  await Promise.all(sites.map((s) => worker(s)));
  // Whatever is left (all sites down or stopped) counts as failed.
  for (const e of queue) failed.push({ task: e.task, error: stop.stopped ? 'Stopped.' : 'No AI site left to run it.' });
  return { results, failed };
}
