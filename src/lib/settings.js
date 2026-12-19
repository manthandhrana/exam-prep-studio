import { useSyncExternalStore } from 'react';

const KEY = 'eps.settings.v2';

const DEFAULTS = {
  // How prompts are run:
  //   browser = your logged-in AI chat tabs, driven by the AI bridge Chrome extension
  //   manual  = copy the prompt, paste the answer back (fallback when Chrome is not available)
  engine: 'browser',
  sites: ['openai'], // AI sites to ask; several = multi-AI compare & merge
  judge: '', // optional site that reviews all answers and writes the final version
  language: 'hinglish',
  bridgeUrl: '', // developers only: another server's browser bridge ('' = this site's server)
  accessCode: '',
  cloudinaryUrl: '',
  autoSync: true,
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const s = { ...DEFAULTS, ...saved };
    if (!Array.isArray(s.sites) || !s.sites.length) s.sites = DEFAULTS.sites;
    if (!['browser', 'manual'].includes(s.engine)) s.engine = 'browser';
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

let settings = load();
const listeners = new Set();

export function getSettings() {
  return settings;
}

export function setSettings(patch) {
  settings = typeof patch === 'function' ? patch(settings) : { ...settings, ...patch };
  localStorage.setItem(KEY, JSON.stringify(settings));
  listeners.forEach((l) => l());
}

export function useSettings() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => settings
  );
}
