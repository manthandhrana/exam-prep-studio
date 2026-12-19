// Data-lake storage: local disk or Cloudinary, chosen by STORAGE in .env.
import { Router } from 'express';
import { resolveStorage, ID_RE } from '@server/services/storage.js';
import { asyncJson, httpError, serverSecretsAllowed } from '@server/lib/http.js';

const router = Router();

function backendFor(req) {
  return resolveStorage({
    headerCloudinaryUrl: req.get('x-cloudinary-url'),
    allowServerSecrets: serverSecretsAllowed(req),
  });
}

function checkId(id) {
  if (!ID_RE.test(id || '') || String(id).includes('..')) throw httpError(400, 'Invalid id.');
  return id;
}

router.post(
  '/save',
  asyncJson(async (req) => {
    const { backend, mode } = backendFor(req);
    return { ...(await backend.save(checkId(req.body?.id), req.body?.data)), mode };
  })
);

router.post(
  '/list',
  asyncJson(async (req) => {
    const { backend, mode } = backendFor(req);
    const prefix = req.body?.prefix || 'examprep/';
    if (!prefix.startsWith('examprep/')) throw httpError(400, 'Invalid prefix.');
    return { mode, files: await backend.list(prefix) };
  })
);

router.post(
  '/get',
  asyncJson(async (req) => ({ data: await backendFor(req).backend.get(checkId(req.body?.id)) }))
);

router.post(
  '/delete',
  asyncJson(async (req) => backendFor(req).backend.remove(checkId(req.body?.id)))
);

export default router;
