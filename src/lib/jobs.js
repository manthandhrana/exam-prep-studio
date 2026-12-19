// Every AI prompt of this page, wherever it was started (Studio, very deep notes, MCQ mega
// bank, syllabus…): what it is making, on which AI site, what it is doing right now, and its
// chat. The "AI jobs" panel lists them: show the AI tab, copy the prompt, paste the answer
// yourself, or stop one. Finished ones stay listed for a while.
import { useSyncExternalStore } from 'react';

let jobs = []; // newest first: { id, site, label, prompt, chatUrl, step, chars, state, startedAt, endedAt?, error?, extId? }
const controls = new Map(); // id -> { cancel(), paste(text) -> error message | '' }
const listeners = new Set();
let seq = 0;
const KEEP_FINISHED = 12;
const FINISHED_FOR_MS = 60 * 60 * 1000;

function set(next) {
  const now = Date.now();
  let finished = 0;
  jobs = next.filter((j) => j.state === 'running' || (++finished <= KEEP_FINISHED && now - (j.endedAt || now) < FINISHED_FOR_MS));
  listeners.forEach((l) => l());
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** All jobs, newest first. */
export function useJobs() {
  return useSyncExternalStore(subscribe, () => jobs);
}

/** How many are running now. */
export function useRunningCount() {
  return useSyncExternalStore(subscribe, () => jobs.filter((j) => j.state === 'running').length);
}

/**
 * Register a prompt that starts running. Returns { id, get(), update(patch), end(patch) }.
 * cancel() stops it; paste(text) finishes it with an answer copied from the AI tab and
 * returns '' or why that text cannot be used.
 */
export function startJob({ site, label, prompt, chatUrl, cancel, paste }) {
  const id = `job${++seq}`;
  const job = { id, site, label, prompt, chatUrl: chatUrl || null, step: 'Starting…', chars: 0, state: 'running', startedAt: Date.now() };
  controls.set(id, { cancel, paste });
  set([job, ...jobs]);
  const patchJob = (p) => set(jobs.map((j) => (j.id === id ? { ...j, ...p } : j)));
  return {
    id,
    get: () => jobs.find((j) => j.id === id) || job,
    update(p) {
      if (controls.has(id)) patchJob(p);
    },
    end(p) {
      if (!controls.has(id)) return;
      controls.delete(id);
      patchJob({ state: 'done', ...p, endedAt: Date.now() });
    },
  };
}

export const cancelJob = (id) => controls.get(id)?.cancel?.();
export const pasteJobAnswer = (id, text) => controls.get(id)?.paste?.(text) ?? 'This job has already finished.';
export const clearFinished = () => set(jobs.filter((j) => j.state === 'running'));

/** A short name for a prompt when the caller gave none. */
export function guessLabel(prompt) {
  const t = String(prompt || '');
  const task = t.match(/(?:^|\n)\s*(?:TASK|Task)\s*[:—-]\s*([^\n]{6,})/)?.[1];
  const line = task || t.split('\n').find((l) => l.trim().length > 10) || 'AI prompt';
  const s = line.replace(/\s+/g, ' ').trim();
  return s.length > 90 ? s.slice(0, 88) + '…' : s;
}
