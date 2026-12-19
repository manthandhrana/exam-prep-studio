// The site is split into files that load on demand. When a new version is deployed while a
// page is open, a file of the old version can be missing for a moment (or for good, if its
// name changed). These helpers retry, reload once, or ask for a reload.
import { lazy } from 'react';

export const RELOAD_MSG = 'The site was just updated, so this page is out of date. Reload the page (F5) and try again.';

export function isChunkLoadError(e) {
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(String(e?.message || e || ''));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** import() with one retry; a second failure becomes a clear "reload the page" error. */
export async function importWithRetry(load) {
  try {
    return await load();
  } catch (e) {
    if (!isChunkLoadError(e)) throw e;
    await sleep(1500);
    try {
      return await load();
    } catch (e2) {
      throw isChunkLoadError(e2) ? new Error(RELOAD_MSG) : e2;
    }
  }
}

/** React.lazy for a page: if its file cannot be loaded, reload the site once (at most every 30 s). */
export function lazyPage(load) {
  return lazy(() =>
    importWithRetry(load).catch((e) => {
      const last = Number(sessionStorage.getItem('examprep:reloadedForUpdate') || 0);
      if (e.message === RELOAD_MSG && Date.now() - last > 30_000) {
        sessionStorage.setItem('examprep:reloadedForUpdate', String(Date.now()));
        location.reload();
        return new Promise(() => {}); // keep showing the spinner until the page reloads
      }
      throw e;
    })
  );
}
