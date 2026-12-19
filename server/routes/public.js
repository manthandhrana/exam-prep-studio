// Public courses: anyone who opens the website can read them, without the access code.
// Only files under examprep/_public/ are served (read-only); the owner's browser writes them
// there when a course is made public, and deletes them when it is made private again.
import { Router } from 'express';
import { resolveStorage, ID_RE } from '@server/services/storage.js';
import { asyncJson, httpError } from '@server/lib/http.js';

const router = Router();
export const PUBLIC_PREFIX = 'examprep/_public/';

// A short cache, so many visitors at once do not each ask the storage for the same file.
const cache = new Map(); // id -> { at, data }
const CACHE_MS = 15_000;

router.get(
  '/get',
  asyncJson(async (req, res) => {
    const id = String(req.query.id || '');
    if (!id.startsWith(PUBLIC_PREFIX) || !ID_RE.test(id) || id.includes('..')) throw httpError(400, 'Not a public file.');
    res.set('cache-control', 'no-store');
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < CACHE_MS) return { data: hit.data };
    // The website's own storage (never a storage named by the visitor).
    const { backend } = resolveStorage({ headerCloudinaryUrl: null, allowServerSecrets: true });
    const data = await backend.get(id);
    cache.set(id, { at: Date.now(), data });
    if (cache.size > 500) cache.delete(cache.keys().next().value);
    return { data };
  })
);

export default router;
