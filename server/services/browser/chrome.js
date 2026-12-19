// Find and start Chrome; connect to it over remote debugging (modes app / your / auto).
//
// CHROME_MODE in .env:
//  extension (default) – your everyday Chrome with the "Exam Prep Studio – AI bridge"
//                   extension (folder /extension, load it once). Same browser, same logins,
//                   and no remote debugging, so no "Allow remote debugging?" popup ever.
//                   See server/services/browser/extension.js.
//  app            – a separate Chrome profile started by the app with --remote-debugging-port
//                   (CHROME_DEBUG_PORT, default 9333). No popup, but you log in there once.
//  your           – your everyday Chrome, when remote debugging is switched on there
//               (chrome://inspect/#remote-debugging → Allow). Chrome then writes a
//               DevToolsActivePort file into its profile folder; we read it and connect.
//               You are already logged in to ChatGPT/Claude/… so nothing else is needed.
//               Chrome asks "Allow remote debugging?" for every new connection (Chrome's
//               own rule, cannot be made permanent) — the server keeps ONE connection, so
//               it is one click per app start.
//  auto           – your everyday Chrome if available, otherwise the app profile.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const DEBUG_PORT = Number(process.env.CHROME_DEBUG_PORT) || 9333;
const APP_CDP = `http://127.0.0.1:${DEBUG_PORT}`;
const MODE = () => (process.env.CHROME_MODE || 'extension').toLowerCase();
export const chromeMode = MODE;
const autoLaunch = () => (process.env.CHROME_AUTO_LAUNCH || 'true').toLowerCase() !== 'false';

/** Is any Chrome running? (Windows only; null = unknown) */
export function isChromeRunning() {
  if (process.platform !== 'win32') return Promise.resolve(null);
  const exe = path.basename(findChrome() || 'chrome.exe');
  return new Promise((resolve) =>
    execFile('tasklist', ['/FI', `IMAGENAME eq ${exe}`, '/NH'], { windowsHide: true }, (err, out) => resolve(!err && out.toLowerCase().includes(exe.toLowerCase())))
  );
}

/** Open URLs in your everyday Chrome (starts it when closed; no debugging flags). */
export function openInUserChrome(urls = []) {
  const exe = findChrome();
  if (!exe) throw Object.assign(new Error('Chrome not found. Set CHROME_PATH in .env.'), { status: 400 });
  spawn(exe, urls, { detached: true, stdio: 'ignore', windowsHide: false }).unref();
  return { opened: urls.length, kind: 'extension', exe };
}

/** Extension mode: make sure your Chrome is running so the extension can connect. */
export async function ensureUserChrome() {
  if (!autoLaunch()) return false;
  if ((await isChromeRunning()) === true) return false;
  openInUserChrome([]);
  return true;
}

export function profileDir() {
  return process.env.CHROME_PROFILE_DIR || path.join(os.homedir(), '.exam-prep-chrome');
}

export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

// Where everyday Chrome keeps its profile (and DevToolsActivePort when debugging is on).
function userDataDirs() {
  const home = os.homedir();
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  return [
    process.env.CHROME_USER_DATA_DIR,
    path.join(local, 'Google', 'Chrome', 'User Data'),
    path.join(local, 'Google', 'Chrome Beta', 'User Data'),
    path.join(local, 'Google', 'Chrome SxS', 'User Data'),
    path.join(local, 'Microsoft', 'Edge', 'User Data'),
    path.join(home, 'Library', 'Application Support', 'Google', 'Chrome'),
    path.join(home, '.config', 'google-chrome'),
    path.join(home, '.config', 'chromium'),
  ].filter(Boolean);
}

function portOpen(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ host: '127.0.0.1', port });
    const done = (ok) => {
      sock.destroy();
      resolve(ok);
    };
    sock.setTimeout(800, () => done(false));
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
  });
}

/** Everyday Chrome with remote debugging allowed → ws endpoint, else null. */
async function yourChromeEndpoint() {
  for (const dir of userDataDirs()) {
    const file = path.join(dir, 'DevToolsActivePort');
    if (!fs.existsSync(file)) continue;
    const [port, wsPath] = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    if (!port || !wsPath) continue;
    if (Number(port) === DEBUG_PORT) continue; // that is the app's own Chrome
    if (await portOpen(Number(port))) return { ws: `ws://127.0.0.1:${port}${wsPath}`, port: Number(port), dir };
  }
  return null;
}

/** The app's own debug Chrome → /json/version info, else null. */
export async function cdpVersion() {
  try {
    const res = await fetch(`${APP_CDP}/json/version`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Which Chrome we can use right now: { kind: 'your'|'app', endpoint, label } or null. */
export async function discover() {
  const mode = MODE();
  if (mode !== 'app') {
    const yours = await yourChromeEndpoint();
    if (yours) return { kind: 'your', endpoint: yours.ws, label: `your Chrome (port ${yours.port})` };
  }
  if (mode !== 'your') {
    const v = await cdpVersion();
    if (v) return { kind: 'app', endpoint: APP_CDP, label: `app Chrome (port ${DEBUG_PORT})`, browser: v.Browser };
  }
  return null;
}

let launching = null;

/** Make sure a debuggable Chrome exists (start the app profile if needed) and open URLs in it. */
export async function launchChrome(urls = []) {
  const found = await discover();
  if (found) {
    if (urls.length) {
      const ctx = await getContext();
      for (const u of urls) {
        const p = await ctx.newPage();
        await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
      }
    }
    return { alreadyRunning: true, kind: found.kind };
  }
  if (MODE() === 'your') {
    throw Object.assign(
      new Error('Remote debugging is not enabled in your Chrome. Open chrome://inspect/#remote-debugging and allow it, or set CHROME_MODE=auto.'),
      { status: 409 }
    );
  }
  if (!launching) launching = startAppChrome(urls).finally(() => (launching = null));
  return launching;
}

async function startAppChrome(urls) {
  const exe = findChrome();
  if (!exe) throw Object.assign(new Error('Chrome not found. Set CHROME_PATH in .env.'), { status: 400 });
  const args = [
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profileDir()}`,
    '--no-first-run',
    '--no-default-browser-check',
    // Several AI tabs answer at the same time: keep background tabs running at full speed.
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    ...urls,
  ];
  const child = spawn(exe, args, { detached: true, stdio: 'ignore' });
  child.unref();
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await cdpVersion()) return { launched: true, kind: 'app', exe };
  }
  throw Object.assign(new Error(`Chrome started but remote debugging did not come up on port ${DEBUG_PORT}.`), { status: 502 });
}

let browserPromise = null;
let connectedKind = null;

export function connectionInfo() {
  return connectedKind;
}

export async function getBrowser() {
  if (browserPromise) {
    const b = await browserPromise.catch(() => null);
    if (b && b.isConnected()) return b;
    browserPromise = null;
  }
  let found = await discover();
  if (!found) {
    // Start Chrome automatically — nobody should have to do it by hand.
    if (!autoLaunch()) {
      throw Object.assign(new Error('No Chrome with remote debugging found.'), { status: 409 });
    }
    await launchChrome([]);
    found = await discover();
    if (!found) throw Object.assign(new Error('Could not start Chrome with remote debugging.'), { status: 502 });
  }
  // With your everyday Chrome, Chrome shows "Allow remote debugging?" — wait up to 60 s for the click.
  // playwright-core is loaded only here, so hosted copies (Vercel) never load it.
  const { chromium } = await import('playwright-core');
  browserPromise = chromium.connectOverCDP(found.endpoint, { timeout: 60_000 });
  try {
    const b = await browserPromise;
    connectedKind = found;
    b.on('disconnected', () => {
      browserPromise = null;
      connectedKind = null;
    });
    return b;
  } catch (e) {
    browserPromise = null;
    const hint = found.kind === 'your' ? ' Click "Allow" in the Chrome prompt that asks about remote debugging, then retry.' : '';
    throw Object.assign(new Error(`Could not connect to ${found.label}: ${e.message.split('\n')[0]}.${hint}`), { status: 502 });
  }
}

export async function getContext() {
  const b = await getBrowser();
  return b.contexts()[0] || (await b.newContext());
}

/** Open AI tabs (only if already connected, so status polling never triggers the Allow prompt). */
export async function openPages() {
  if (!browserPromise || !connectedKind) return [];
  const b = await browserPromise.catch(() => null);
  if (!b?.isConnected()) return [];
  return b.contexts().flatMap((c) => c.pages()).map((p) => ({ url: p.url(), title: '' }));
}
