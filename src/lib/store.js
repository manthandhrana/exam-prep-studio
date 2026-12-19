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
  // Small marker left when a course is deleted, so other browsers drop it too.
  deleted: (courseId) => `examprep/_deleted/${courseId}.json`,
  item: (it) => `examprep/${it.courseId}/items/${it.id}.json`,
  attempts: (courseId) => `examprep/${courseId}/attempts.json`,
};

/** " It is deleted from Cloudinary too." (or the server disk) when saves go there, else "". */
export function alsoDeletedNote() {
  if (!serverStorageOn()) return '';
  const mode = getSettings().cloudinaryUrl ? 'cloudinary' : state.server?.storage?.mode;
  return mode === 'cloudinary' ? ' It is deleted from Cloudinary too, and from your other browsers.' : ' It is deleted from the server storage too, and from your other browsers.';
}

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
// seen:      file id -> server time of the version this browser has (pulled or pushed)
// dirty:     file ids whose last upload failed (sent again on the next sync)
// confirmed: file ids this browser has seen in the server's file list; if one of them is
//            missing from a later list, it was deleted (in another browser or in Cloudinary)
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
    meta = { key, seen: new Map(Object.entries(saved.seen || {})), dirty: new Set(saved.dirty || []), confirmed: new Set(saved.confirmed || []) };
  }
  return meta;
}
let metaTimer;
function saveMeta() {
  clearTimeout(metaTimer);
  const m = meta;
  metaTimer = setTimeout(() => m && idbSet('sync:' + m.key, { seen: Object.fromEntries(m.seen), dirty: [...m.dirty], confirmed: [...m.confirmed] }), 300);
}

// Files deleted in this browser (id -> when). They are never pulled back, and a server
// delete that failed (offline, no access code yet) is done again at the next sync.
let gone = null;
async function goneMap() {
  if (!gone) {
    gone = new Map(Object.entries((await idbGet('sync:gone')) || {}));
    for (const [id, at] of gone) if (Date.now() - at > 60 * 864e5) gone.delete(id); // forget after 60 days
  }
  return gone;
}
function saveGone() {
  if (gone) idbSet('sync:gone', Object.fromEntries(gone));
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
  if (gone?.delete(id)) saveGone(); // saved again after a delete: it exists again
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
  (await goneMap()).set(id, Date.now());
  saveGone();
  if (!serverStorageOn()) return; // deleted on the server at the next sync
  try {
    await api.remove(id);
  } catch {
    /* tried again at the next sync */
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
  push(storeId.deleted(id), { kind: 'deleted', courseId: id, at: Date.now() });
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
    const g = await goneMap();
    // Made again after it was deleted here (e.g. the sample course): it is not deleted any more.
    for (const [id, rec] of [...state.courses.map((c) => [storeId.course(c), c]), ...state.items.map((it) => [storeId.item(it), it])]) {
      if (g.has(id) && (rec.createdAt || 0) > g.get(id)) {
        g.delete(id);
        m.seen.delete(id);
        m.confirmed.delete(id);
      }
    }
    saveGone();
    const listed = (await api.list('examprep/')).files || [];
    // 0. Deleted here but still on the server (the delete failed or the server was off): delete again.
    await eachLimited(listed.filter((f) => g.has(f.id)), 4, async (f) => {
      await api.remove(f.id).catch(() => {});
      const course = f.id.match(/^examprep\/([^/]+)\/course\.json$/)?.[1];
      if (course && !listed.some((x) => x.id === storeId.deleted(course))) await push(storeId.deleted(course), { kind: 'deleted', courseId: course, at: Date.now() });
    });
    const files = listed.filter((f) => !g.has(f.id));
    const remoteAt = new Map(files.map((f) => [f.id, Date.parse(f.updatedAt) || 1]));

    // 1. Deleted elsewhere (another browser, or the file was removed in Cloudinary): a file this
    //    browser saw in an earlier list is not there any more → remove it here too. An empty
    //    or cut-off list is not trusted for this.
    let removed = 0;
    if (files.length > 0 && listed.length < 5000) {
      const vanished = (id) => m.confirmed.has(id) && !remoteAt.has(id);
      const goneCourses = new Set(state.courses.filter((c) => vanished(storeId.course(c))).map((c) => c.id));
      const goneItems = new Set(state.items.filter((it) => goneCourses.has(it.courseId) || vanished(storeId.item(it))).map((it) => it.id));
      if (goneCourses.size || goneItems.size) {
        removed = goneCourses.size + goneItems.size;
        setState({
          courses: state.courses.filter((c) => !goneCourses.has(c.id)),
          items: state.items.filter((it) => !goneItems.has(it.id)),
          attempts: state.attempts.filter((a) => !goneCourses.has(a.courseId)),
        });
        persist();
      }
    }
    for (const id of m.confirmed) if (!remoteAt.has(id)) m.confirmed.delete(id);
    for (const f of files) m.confirmed.add(f.id);
    const localIds = new Set([...state.courses.map(storeId.course), ...state.items.map(storeId.item)]);

    // 2. Pull every file this browser does not have, or whose server copy changed since.
    const tracked = (id) => localIds.has(id) || id.endsWith('/attempts.json') || id.startsWith('examprep/_deleted/');
    const want = files.filter((f) => !tracked(f.id) || remoteAt.get(f.id) > (Number(m.seen.get(f.id)) || 0));
    const courses = [];
    const items = [];
    const attempts = [];
    const deletedCourses = [];
    await eachLimited(want, 6, async (f) => {
      try {
        const { data } = await api.get(f.id);
        if (data?.kind === 'course') courses.push(stripKind(data));
        else if (data?.kind === 'item') items.push(stripKind(data));
        else if (data?.kind === 'attempts') attempts.push(...(data.attempts || []));
        else if (data?.kind === 'deleted') deletedCourses.push(data);
        else return;
        m.seen.set(f.id, remoteAt.get(f.id));
      } catch {
        /* unreadable file: try again next time */
      }
    });
    const pulled = mergeData({ courses, items, attempts });
    // A course deleted in another browser (made before it was deleted: the sample course
    // can be made again later with the same id).
    const dropped = new Set(
      deletedCourses.filter((d) => state.courses.some((c) => c.id === d.courseId && (c.createdAt || 0) <= (d.at || 0))).map((d) => d.courseId)
    );
    if (dropped.size) {
      removed += dropped.size + state.items.filter((it) => dropped.has(it.courseId)).length;
      setState({
        courses: state.courses.filter((c) => !dropped.has(c.id)),
        items: state.items.filter((it) => !dropped.has(it.courseId)),
        attempts: state.attempts.filter((a) => !dropped.has(a.courseId)),
      });
      persist();
    }

    // 3. Upload what the server never got (saved offline, before the access code was typed,
    //    or before this storage was switched on) and uploads that failed. A file the server
    //    had once but not any more was deleted elsewhere: it is not uploaded again.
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
    setState({ syncAll: { state: 'done', at: Date.now(), pulled: pulled.courses + pulled.items, pushed: jobs.length, removed } });
  } catch (e) {
    setState({ syncAll: { state: 'error', at: Date.now(), message: e.message } });
  }
}
