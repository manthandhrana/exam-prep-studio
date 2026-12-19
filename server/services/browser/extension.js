// Link between the app server and the "Exam Prep Studio – AI bridge" Chrome extension
// (folder /extension). The extension long-polls GET /api/bridge/ext/poll; we hand it
// commands ({type:'job'|'inspect'|'open'}) and it reports back with /ext/update and /ext/reply.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const EXTENSION_DIR = path.resolve(fileURLToPath(new URL('../../../extension', import.meta.url)));

const pending = []; // commands waiting for the extension
const waiters = new Set(); // open long-poll requests
const replies = new Map(); // reqId -> { resolve, timer }
let lastSeen = 0;
let info = {};

export function extConnected() {
  return waiters.size > 0 || Date.now() - lastSeen < 35_000;
}

export function extStatus() {
  return { connected: extConnected(), version: info.version || null, busy: info.busy || 0, lastSeen: lastSeen || null, dir: EXTENSION_DIR };
}

export function sendToExtension(cmd) {
  for (const w of waiters) {
    waiters.delete(w);
    if (w.res.writableEnded || w.res.destroyed) continue;
    clearTimeout(w.timer);
    w.res.json(cmd);
    return;
  }
  pending.push(cmd);
}

/** GET /ext/poll — answer at once when a command is waiting, else hold the request up to 20 s. */
export function poll(req, res) {
  lastSeen = Date.now();
  info = { version: req.query.v, busy: Number(req.query.busy) || 0 };
  if (pending.length) return res.json(pending.shift());
  const w = {
    res,
    timer: setTimeout(() => {
      waiters.delete(w);
      lastSeen = Date.now();
      if (!res.writableEnded) res.json({});
    }, 20_000),
  };
  waiters.add(w);
  res.on('close', () => {
    clearTimeout(w.timer);
    waiters.delete(w);
  });
}

/** Ask the extension something and wait for its /ext/reply. */
export function extRequest(cmd, timeoutMs = 20_000) {
  const reqId = 'r_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      replies.delete(reqId);
      reject(Object.assign(new Error('The Chrome extension did not answer.'), { status: 504 }));
    }, timeoutMs);
    replies.set(reqId, { resolve, timer });
    sendToExtension({ ...cmd, reqId });
  });
}

export function extReply(reqId, result) {
  const r = replies.get(reqId);
  if (!r) return false;
  clearTimeout(r.timer);
  replies.delete(reqId);
  r.resolve(result);
  return true;
}
