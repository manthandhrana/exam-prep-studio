// Server-side browser bridge (developers): drives ChatGPT / Claude / Gemini / DeepSeek / Copilot /
// Perplexity in a Chrome on the same machine as this server — through the extension
// (long-polling) or Chrome remote debugging. Website users do not need it: the page talks to
// the extension directly (src/lib/extension.js). Off on Vercel / Render unless BRIDGE_ENABLED=true.
import { spawn } from 'node:child_process';
import { Router } from 'express';
import { asyncJson, fail, httpError, requireAccess } from '@server/lib/http.js';
import {
  discover,
  launchChrome,
  profileDir,
  findChrome,
  openPages,
  connectionInfo,
  chromeMode,
  openInUserChrome,
  DEBUG_PORT,
} from '@server/services/browser/chrome.js';
import { createJob, createResearchJob, getJob, cancelJob, inspectSite, applyExtUpdate } from '@server/services/browser/jobs.js';
import { poll, extReply, extStatus, EXTENSION_DIR } from '@server/services/browser/extension.js';
import { SITES, siteForUrl } from '@server/services/browser/sites.js';

const router = Router();
const siteList = () => Object.fromEntries(Object.entries(SITES).map(([id, s]) => [id, { label: s.label, newChatUrl: s.newChatUrl }]));

// Calls from the Chrome extension carry this header. A web page cannot send it to us
// cross-origin without a CORS preflight, which we refuse.
const requireExt = (req, res, next) => (req.get('x-exam-prep-ext') === '1' ? next() : fail(res, 403, 'Extension only.'));

export function bridgeEnabled() {
  const flag = (process.env.BRIDGE_ENABLED || '').toLowerCase();
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return !process.env.VERCEL && !process.env.RENDER;
}

// Let a hosted copy of the app (e.g. https://your-app.vercel.app) talk to the
// bridge running on your PC. List its origin in BRIDGE_ALLOW_ORIGINS.
router.use((req, res, next) => {
  const origin = req.get('origin');
  const allowed = (process.env.BRIDGE_ALLOW_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) {
    res.set({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'content-type, x-access-code',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Private-Network': 'true',
      Vary: 'Origin',
    });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
});

router.use((req, res, next) => {
  if (!bridgeEnabled()) return fail(res, 404, 'Browser bridge is off on this server: AI prompts run through the AI bridge Chrome extension (Settings → AI).');
  next();
});

router.get(
  '/status',
  asyncJson(async () => {
    if (chromeMode() === 'extension') {
      const ext = extStatus();
      return {
        enabled: true,
        mode: 'extension',
        connected: ext.connected,
        kind: 'extension',
        label: 'your Chrome (extension)',
        extension: ext,
        extensionDir: EXTENSION_DIR,
        chromeFound: Boolean(findChrome()),
        tabs: [],
        sites: siteList(),
      };
    }
    const found = await discover();
    const tabs = (await openPages()).map((t) => ({ ...t, site: siteForUrl(t.url) })).filter((t) => t.site);
    return {
      enabled: true,
      connected: Boolean(found),
      kind: found?.kind || null, // 'your' = your everyday Chrome, 'app' = the app's own Chrome profile
      label: found?.label || null,
      attached: Boolean(connectionInfo()),
      port: DEBUG_PORT,
      profileDir: profileDir(),
      chromeFound: Boolean(findChrome()),
      tabs,
      sites: siteList(),
    };
  })
);

router.post(
  '/launch',
  requireAccess,
  asyncJson(async (req) => {
    const ids = Array.isArray(req.body?.sites) ? req.body.sites : [];
    const extra = (Array.isArray(req.body?.urls) ? req.body.urls : []).filter((u) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(u));
    const urls = [...extra, ...ids.map((id) => SITES[id]?.newChatUrl).filter(Boolean)];
    // Extension mode: plain Chrome start (or new tabs in the running Chrome), no debugging flags.
    if (chromeMode() === 'extension') return openInUserChrome(urls);
    return launchChrome(urls);
  })
);

// ---- Chrome extension link ----
router.get('/ext/poll', requireExt, poll);
router.post('/ext/update', requireExt, (req, res) => res.json(applyExtUpdate(req.body)));
router.post('/ext/reply', requireExt, (req, res) => res.json({ ok: extReply(req.body?.reqId, req.body?.result) }));

// One-time setup helper: opens chrome://extensions in your Chrome and the extension folder.
router.post(
  '/ext/setup',
  requireAccess,
  asyncJson(async () => {
    openInUserChrome(['chrome://extensions/']);
    if (process.platform === 'win32') spawn('explorer.exe', [EXTENSION_DIR], { detached: true, stdio: 'ignore' }).unref();
    return { ok: true, dir: EXTENSION_DIR };
  })
);

router.post(
  '/run',
  requireAccess,
  asyncJson(async (req) => {
    const { provider, prompt, chatUrl, attachment, timeoutSec } = req.body || {};
    if (!prompt || typeof prompt !== 'string') throw httpError(400, 'Prompt is empty.');
    if (chatUrl && !siteForUrl(chatUrl)) throw httpError(400, 'That chat link is not from a supported AI site (ChatGPT, Claude, Gemini, DeepSeek, Copilot, Perplexity).');
    return { job: createJob({ provider, prompt, chatUrl, attachment, timeoutSec }) };
  })
);

// Google-dork research: searches + page/PDF reading → one source-material text.
router.post(
  '/research',
  requireAccess,
  asyncJson(async (req) => {
    const queries = (Array.isArray(req.body?.queries) ? req.body.queries : []).map((q) => String(q).trim()).filter(Boolean).slice(0, 12);
    if (!queries.length) throw httpError(400, 'Give at least one search query.');
    const perQuery = Math.min(Math.max(Number(req.body?.perQuery) || 3, 1), 6);
    const maxPages = Math.min(Math.max(Number(req.body?.maxPages) || 8, 1), 20);
    return { job: createResearchJob({ queries, perQuery, maxPages, maxPdfs: 5 }) };
  })
);

router.get(
  '/job/:id',
  asyncJson(async (req) => {
    const job = getJob(req.params.id);
    if (!job) throw httpError(404, 'Job not found (the server may have restarted).');
    return { job };
  })
);

// Debug helper: what do the selectors match on the open tab of this site?
router.get(
  '/inspect/:site',
  requireAccess,
  asyncJson(async (req) => inspectSite(req.params.site, String(req.query.find || '')))
);

router.post(
  '/job/:id/cancel',
  asyncJson(async (req) => ({ job: cancelJob(req.params.id) }))
);

export default router;
