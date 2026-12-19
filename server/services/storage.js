// Storage backends for the "data lake" (courses, generated notes, question sets, attempts).
// Chosen by .env:
//   STORAGE=local       -> JSON files on the server disk (LOCAL_DATA_DIR, default ./data)
//   STORAGE=cloudinary  -> raw JSON uploads to Cloudinary (needs CLOUDINARY_URL)
//   STORAGE=none        -> server stores nothing; the browser's IndexedDB is the only copy
// If STORAGE is not set: cloudinary when CLOUDINARY_URL exists, otherwise local.
// A Cloudinary URL typed into the app's Settings (sent as x-cloudinary-url) always
// selects Cloudinary for that request.
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseCloudinaryUrl, uploadJSON, listRaw, destroyRaw } from '@server/services/cloudinary.js';

export const ID_RE = /^examprep\/[A-Za-z0-9_\-/.]+$/;

function localDir() {
  if (process.env.LOCAL_DATA_DIR) return path.resolve(process.env.LOCAL_DATA_DIR);
  // Vercel's filesystem is read-only except /tmp (and /tmp is wiped between cold starts).
  if (process.env.VERCEL) return '/tmp/examprep-data';
  return path.resolve('data');
}

export function storageMode() {
  const m = (process.env.STORAGE || '').trim().toLowerCase();
  if (m === 'local' || m === 'cloudinary' || m === 'none') return m;
  return parseCloudinaryUrl(process.env.CLOUDINARY_URL) ? 'cloudinary' : 'local';
}

export function storageInfo() {
  const mode = storageMode();
  const info = { mode, configured: true, durable: true, note: '' };
  if (mode === 'cloudinary') {
    const c = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
    info.configured = Boolean(c);
    info.cloudName = c?.cloudName || null;
    if (!c) info.note = 'STORAGE=cloudinary but CLOUDINARY_URL is missing or invalid.';
  } else if (mode === 'local') {
    info.dir = localDir();
    if (process.env.VERCEL) {
      info.durable = false;
      info.note = 'Vercel has no persistent disk: local files vanish on redeploy/cold start. Use STORAGE=cloudinary on Vercel.';
    } else if (process.env.RENDER) {
      info.note = 'On Render, attach a Persistent Disk and point LOCAL_DATA_DIR at it, otherwise files reset on each deploy.';
    }
  } else {
    info.durable = false;
    info.note = 'Server storage disabled; data lives only in this browser.';
  }
  return info;
}

function localPath(id) {
  if (!ID_RE.test(id) || id.includes('..')) throw Object.assign(new Error('Invalid id.'), { status: 400 });
  const file = id.endsWith('.json') ? id : `${id}.json`;
  return path.join(localDir(), ...file.split('/'));
}

const local = {
  async save(id, data) {
    const file = localPath(id);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(data), 'utf8');
    const st = await fs.stat(file);
    return { id, url: null, bytes: st.size, updatedAt: st.mtime.toISOString() };
  },
  async list(prefix) {
    const base = localDir();
    const out = [];
    async function walk(dir) {
      let entries = [];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await walk(full);
        else if (e.name.endsWith('.json')) {
          const id = path.relative(base, full).split(path.sep).join('/');
          if (id.startsWith(prefix)) {
            const st = await fs.stat(full);
            out.push({ id, url: null, bytes: st.size, updatedAt: st.mtime.toISOString() });
          }
        }
      }
    }
    await walk(path.join(base, 'examprep'));
    return out;
  },
  async get(id) {
    try {
      return JSON.parse(await fs.readFile(localPath(id), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') throw Object.assign(new Error('Not found.'), { status: 404 });
      throw e;
    }
  },
  async remove(id) {
    await fs.rm(localPath(id), { force: true });
    return { ok: true };
  },
};

function cloud(creds) {
  return {
    async save(id, data) {
      const r = await uploadJSON(creds, id, data);
      return { id: r.publicId, url: r.url, bytes: r.bytes, updatedAt: new Date((r.version || Date.now() / 1000) * 1000).toISOString() };
    },
    async list(prefix) {
      const files = await listRaw(creds, prefix);
      return files.map((f) => ({ id: f.publicId, url: f.url, bytes: f.bytes, updatedAt: f.version ? new Date(f.version * 1000).toISOString() : f.createdAt }));
    },
    async get(id) {
      const res = await fetch(`https://res.cloudinary.com/${creds.cloudName}/raw/upload/${id}?_=${Date.now()}`, {
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw Object.assign(new Error(`Cloudinary fetch ${res.status}`), { status: res.status === 404 ? 404 : 502 });
      return res.json();
    },
    async remove(id) {
      return destroyRaw(creds, id);
    },
  };
}

/**
 * Resolve the backend for a request. Returns { backend, mode } or throws {status, message}.
 * `allowServerSecrets` is false when an access code is required and was not given.
 */
export function resolveStorage({ headerCloudinaryUrl, allowServerSecrets }) {
  const fromHeader = parseCloudinaryUrl(headerCloudinaryUrl);
  if (fromHeader) return { backend: cloud(fromHeader), mode: 'cloudinary' };
  const mode = storageMode();
  if (mode === 'none') throw Object.assign(new Error('Server storage is disabled (STORAGE=none).'), { status: 400 });
  if (!allowServerSecrets) throw Object.assign(new Error('Access code required to use server storage.'), { status: 401 });
  if (mode === 'local') return { backend: local, mode };
  const creds = parseCloudinaryUrl(process.env.CLOUDINARY_URL);
  if (!creds) throw Object.assign(new Error('STORAGE=cloudinary but CLOUDINARY_URL is not set.'), { status: 400 });
  return { backend: cloud(creds), mode };
}
