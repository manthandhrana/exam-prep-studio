// App data store: courses, generated items (notes, quick sheets, question sets...)
// and practice attempts. Persisted in IndexedDB; mirrored to server storage
// (local disk or Cloudinary, per .env) when auto-sync is on. On every start (and when
// the tab comes back after a while) it also syncs both ways, so a reload or another
// browser shows everything that was saved.
import { useSyncExternalStore } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { api } from '@/lib/api.js';
import { getSettings } from '@/lib/settings.js';

let state = { ready: false, courses: [], items: [], attempts: [], server: null, sync: {}, syncAll: null };
const listeners = new Set();

function emit() {
  listeners.forEach((l) => l());
}

function setState(patch) {
  state = { ...state, ...patch };
  emit();
}

export function getState() {
  return state;
}

export function useStore(selector = (s) => s) {
  return selector(
    useSyncExternalStore(
      (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      () => state
    )
  );
}

let saveTimer;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    idbSet('courses', state.courses);
    idbSet('items', state.items);
    idbSet('attempts', state.attempts);
  }, 150);
}

export async function initStore() {
  const [courses, items, attempts] = await Promise.all([idbGet('courses'), idbGet('items'), idbGet('attempts')]);
  setState({ ready: true, courses: courses || [], items: items || [], attempts: attempts || [] });
  refreshServer();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastSync > 60_000) syncWithServer();
  });
}

export async function refreshServer() {
  try {
    setState({ server: await api.health() });
  } catch (e) {
    setState({ server: { ok: false, error: e.message } });
  }
  syncWithServer();
}

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- server storage paths ----------
export const storeId = {
  course: (c) => `examprep/${c.id}/course.json`,
  item: (it) => `examprep/${it.courseId}/items/${it.id}.json`,
  attempts: (courseId) => `examprep/${courseId}/attempts.json`,
};

export function serverStorageOn() {
  const s = getSettings();
  if (!s.autoSync) return false;
  if (s.cloudinaryUrl) return true;
  const st = state.server?.storage;
  if (!state.server?.ok || !st || st.mode === 'none' || !st.configured) return false;
  if (state.server.accessCodeRequired && !state.server.accessCodeValid) return false;
  return true;
}

function markSync(key, value) {
  setState({ sync: { ...state.sync, [key]: value } });
}

// ---------- what the server already has (per storage backend, kept in IndexedDB) ----------
// seen:  file id -> server time of the version this browser has (pulled or pushed)
// dirty: file ids whose last upload failed (sent again on the next sync)
function backendKey() {
  const s = getSettings();
  if (s.cloudinaryUrl) return 'cloudinary:' + (s.cloudinaryUrl.split('@')[1] || '').trim();
  const st = state.server?.storage;
  return st ? `${st.mode}:${st.cloudName || st.dir || ''}` : '';
}
let meta = null;
async function syncMeta() {
  const key = backendKey();
  if (!meta || meta.key !== key) {
    const saved = (await idbGet('sync:' + key)) || {};
    meta = { key, seen: new Map(Object.entries(saved.seen || {})), dirty: new Set(saved.dirty || []) };
  }
  return meta;
}
let metaTimer;
function saveMeta() {
  clearTimeout(metaTimer);
  const m = meta;
  metaTimer = setTimeout(() => m && idbSet('sync:' + m.key, { seen: Object.fromEntries(m.seen), dirty: [...m.dirty] }), 300);
}

// One upload at a time per file; a save made meanwhile is sent right after (latest wins).
const uploads = new Map(); // id -> { next }
async function push(id, data) {
  if (!serverStorageOn()) return;
  const busy = uploads.get(id);
  if (busy) {
    busy.next = data;
    return;
  }
  const slot = { next: null };
  uploads.set(id, slot);
  for (let cur = data; cur; cur = slot.next, slot.next = null) {
    markSync(id, { state: 'saving' });
    const m = await syncMeta();
    try {
      const r = await api.save(id, cur);
      m.seen.set(id, Date.parse(r.updatedAt) || Date.now());
      m.dirty.delete(id);
      markSync(id, { state: 'saved', url: r.url, at: Date.now(), mode: r.mode });
    } catch (e) {
      m.dirty.add(id);
      markSync(id, { state: 'error', message: e.message });
    }
    saveMeta();
  }
  uploads.delete(id);
}

function pushCourse(c) {
  push(storeId.course(c), { kind: 'course', ...c });
}
function pushItem(it) {
  push(storeId.item(it), { kind: 'item', ...it });
}
function pushAttempts(courseId) {
  push(storeId.attempts(courseId), {
    kind: 'attempts',
    courseId,
    attempts: state.attempts.filter((a) => a.courseId === courseId),
  });
}
async function removeRemote(id) {
  if (!serverStorageOn()) return;
  try {
    await api.remove(id);
  } catch {
    /* best effort */
  }
}

// ---------- courses ----------
export function addCourse(course) {
  const c = { id: uid('c_'), createdAt: Date.now(), updatedAt: Date.now(), ...course };
  setState({ courses: [c, ...state.courses] });
  persist();
  pushCourse(c);
  return c;
}

export function updateCourse(id, patch) {
  let updated;
  setState({
    courses: state.courses.map((c) => (c.id === id ? (updated = { ...c, ...patch, updatedAt: Date.now() }) : c)),
  });
  persist();
  if (updated) pushCourse(updated);
}

export function deleteCourse(id) {
  const items = state.items.filter((i) => i.courseId === id);
  const course = state.courses.find((c) => c.id === id);
  setState({
    courses: state.courses.filter((c) => c.id !== id),
    items: state.items.filter((i) => i.courseId !== id),
    attempts: state.attempts.filter((a) => a.courseId !== id),
  });
  persist();
  if (course) removeRemote(storeId.course(course));
  items.forEach((it) => removeRemote(storeId.item(it)));
  removeRemote(storeId.attempts(id));
}

// ---------- items ----------
export function addItem(item) {
  const it = { id: uid('i_'), createdAt: Date.now(), updatedAt: Date.now(), ...item };
  setState({ items: [it, ...state.items] });
  persist();
  pushItem(it);
  return it;
}

export function updateItem(id, patch) {
  let updated;
  setState({ items: state.items.map((i) => (i.id === id ? (updated = { ...i, ...patch, updatedAt: Date.now() }) : i)) });
  persist();
  if (updated) pushItem(updated);
}

export function deleteItem(id) {
  const it = state.items.find((i) => i.id === id);
  setState({ items: state.items.filter((i) => i.id !== id) });
  persist();
  if (it) removeRemote(storeId.item(it));
}

// ---------- attempts ----------
export function addAttempt(attempt) {
  const a = { id: uid('a_'), createdAt: Date.now(), ...attempt };
  setState({ attempts: [a, ...state.attempts] });
  persist();
  pushAttempts(a.courseId);
  return a;
}

// ---------- bulk ----------
function mergeById(local, incoming) {
  const map = new Map(local.map((x) => [x.id, x]));
  let added = 0;
  for (const x of incoming) {
    if (!x || !x.id) continue;
    const cur = map.get(x.id);
    if (!cur) added++;
    if (!cur || (x.updatedAt || x.createdAt || 0) >= (cur.updatedAt || cur.createdAt || 0)) map.set(x.id, x);
  }
  return { list: [...map.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)), added };
}

export function mergeData({ courses = [], items = [], attempts = [] }) {
  const c = mergeById(state.courses, courses);
  const i = mergeById(state.items, items);
  const a = mergeById(state.attempts, attempts);
  setState({ courses: c.list, items: i.list, attempts: a.list });
  persist();
  return { courses: c.added, items: i.added, attempts: a.added };
}

export function exportData(courseId) {
  const pick = (arr) => (courseId ? arr.filter((x) => (x.courseId || x.id) === courseId) : arr);
  return {
    format: 'examprep-datalake',
    version: 1,
    exportedAt: new Date().toISOString(),
    courses: courseId ? state.courses.filter((c) => c.id === courseId) : state.courses,
    items: pick(state.items),
    attempts: pick(state.attempts),
  };
}

export async function pushAll(onProgress) {
  const jobs = [
    ...state.courses.map((c) => () => api.save(storeId.course(c), { kind: 'course', ...c })),
    ...state.items.map((it) => () => api.save(storeId.item(it), { kind: 'item', ...it })),
    ...state.courses.map((c) => () =>
      api.save(storeId.attempts(c.id), {
        kind: 'attempts',
        courseId: c.id,
        attempts: state.attempts.filter((a) => a.courseId === c.id),
      })
    ),
  ];
  let done = 0;
  const errors = [];
  for (const job of jobs) {
    try {
      await job();
    } catch (e) {
      errors.push(e.message);
    }
    onProgress?.(++done, jobs.length);
  }
  return { total: jobs.length, errors };
}

export async function pullAll(onProgress) {
  const { files } = await api.list('examprep/');
  const courses = [];
  const items = [];
  const attempts = [];
  let done = 0;
  for (const f of files) {
    try {
      const { data } = await api.get(f.id);
      if (data?.kind === 'course') courses.push(stripKind(data));
      else if (data?.kind === 'item') items.push(stripKind(data));
      else if (data?.kind === 'attempts') attempts.push(...(data.attempts || []));
    } catch {
      /* skip unreadable file */
    }
    onProgress?.(++done, files.length);
  }
  return mergeData({ courses, items, attempts });
}

function stripKind({ kind, ...rest }) {
  return rest;
}

// ---------- two-way sync ----------
let syncing = null;
let lastSync = 0;

/** Pull what other browsers saved; upload what the server never got. Safe to call often. */
export function syncWithServer() {
  if (!state.ready || !serverStorageOn()) return Promise.resolve(null);
  if (!syncing) {
    syncing = runSync().finally(() => {
      syncing = null;
      lastSync = Date.now();
    });
  }
  return syncing;
}

async function eachLimited(list, n, fn) {
  let next = 0;
  const worker = async () => {
    while (next < list.length) await fn(list[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, worker));
}

async function runSync() {
  setState({ syncAll: { state: 'syncing', at: Date.now() } });
  try {
    const m = await syncMeta();
    const { files } = await api.list('examprep/');
    const remoteAt = new Map(files.map((f) => [f.id, Date.parse(f.updatedAt) || 1]));
    const localIds = new Set([...state.courses.map(storeId.course), ...state.items.map(storeId.item)]);

    // 1. Pull every file this browser does not have, or whose server copy changed since.
    const want = files.filter((f) => !(localIds.has(f.id) || f.id.endsWith('/attempts.json')) || remoteAt.get(f.id) > (Number(m.seen.get(f.id)) || 0));
    const courses = [];
    const items = [];
    const attempts = [];
    await eachLimited(want, 6, async (f) => {
      try {
        const { data } = await api.get(f.id);
        if (data?.kind === 'course') courses.push(stripKind(data));
        else if (data?.kind === 'item') items.push(stripKind(data));
        else if (data?.kind === 'attempts') attempts.push(...(data.attempts || []));
        else return;
        m.seen.set(f.id, remoteAt.get(f.id));
      } catch {
        /* unreadable file: try again next time */
      }
    });
    const pulled = mergeData({ courses, items, attempts });

    // 2. Upload what the server never got (saved offline, before the access code was typed,
    //    or before this storage was switched on) and uploads that failed. A file the server
    //    had once but not any more was deleted in another browser: it is not uploaded again.
    const missing = (id) => m.dirty.has(id) || (!remoteAt.has(id) && !m.seen.has(id));
    const jobs = [];
    for (const c of state.courses) if (missing(storeId.course(c))) jobs.push(() => push(storeId.course(c), { kind: 'course', ...c }));
    for (const it of state.items) if (missing(storeId.item(it))) jobs.push(() => push(storeId.item(it), { kind: 'item', ...it }));
    for (const c of state.courses) {
      const id = storeId.attempts(c.id);
      if (state.attempts.some((a) => a.courseId === c.id) && missing(id)) jobs.push(() => pushAttempts(c.id));
    }
    await eachLimited(jobs, 4, (job) => job());
    saveMeta();
    setState({ syncAll: { state: 'done', at: Date.now(), pulled: pulled.courses + pulled.items, pushed: jobs.length } });
  } catch (e) {
    setState({ syncAll: { state: 'error', at: Date.now(), message: e.message } });
  }
}
