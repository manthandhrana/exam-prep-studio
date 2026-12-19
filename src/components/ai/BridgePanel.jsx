// Shows whether the browser bridge can reach your AI chats.
// Default (extension mode): your own Chrome + the "Exam Prep Studio – AI bridge" extension,
// so you stay logged in and Chrome never asks "Allow remote debugging?".
import { useEffect, useState, useCallback } from 'react';
import { RefreshCw, LogIn, CircleCheck, CircleX, Info, Puzzle, Copy } from 'lucide-react';
import { api } from '@/lib/api.js';
import { Spinner, copyText } from '@/components/ui/index.jsx';
import { SITES } from '@/lib/constants.js';

function ExtensionSetup({ st, onOpen, busy }) {
  return (
    <div className="w-full rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
      <div className="flex items-center gap-1.5 font-semibold">
        <Puzzle size={13} /> One-time setup: add the extension to your Chrome (2 minutes, never again)
      </div>
      <ol className="mt-1 list-decimal space-y-0.5 pl-5">
        <li>
          Click <b>Open extensions page</b>. It opens <code>chrome://extensions</code> in your Chrome and the extension folder.
        </li>
        <li>
          Switch on <b>Developer mode</b> (top right).
        </li>
        <li>
          Drag the <b>extension</b> folder onto the page, or click <b>Load unpacked</b> and choose:
          <span className="ml-1 inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 font-mono text-[11px]">
            {st.extensionDir}
            <button className="opacity-60 hover:opacity-100" title="Copy path" onClick={() => copyText(st.extensionDir)}>
              <Copy size={11} />
            </button>
          </span>
        </li>
      </ol>
      <div className="mt-1.5 flex items-center gap-2">
        <button className="btn btn-sm btn-gold" onClick={onOpen} disabled={busy}>
          {busy ? <Spinner size={12} /> : <Puzzle size={12} />} Open extensions page
        </button>
        <span className="opacity-80">This panel turns green by itself once the extension is added.</span>
      </div>
    </div>
  );
}

export default function BridgePanel() {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSt(await api.bridgeStatus());
      setErr('');
    } catch (e) {
      setSt(null);
      setErr(e.message);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  async function doAction(fn) {
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (err && !st) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
        <CircleX size={14} className="mt-0.5 shrink-0" />
        <div>
          <b>Browser bridge not reachable.</b> {err}
          <div className="mt-0.5 text-red-700">Start the app on your PC with <code>npm run dev</code>. For a hosted copy, set Settings → Bridge URL to your PC.</div>
        </div>
      </div>
    );
  }
  if (!st) return null;

  const isExt = st.kind === 'extension';
  const loginButton = (
    <button
      className="btn btn-sm"
      disabled={busy || !st.chromeFound}
      onClick={() => doAction(() => api.bridgeLaunch(SITES.map((s) => s.id)))}
      title="Opens every AI site in a tab so you can check you are logged in"
    >
      {busy ? <Spinner size={12} /> : <LogIn size={12} />} Open AI sites
    </button>
  );

  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border px-3 py-2 text-xs ${
        st.connected ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-700'
      }`}
    >
      {st.connected ? (
        <>
          <span className="flex items-center gap-1 font-semibold">
            <CircleCheck size={13} /> Connected to {st.label || 'Chrome'}
          </span>
          <span className="opacity-80">
            {isExt
              ? 'Prompts open in a separate window of your Chrome, where you are already logged in. No "Allow" popup.'
              : st.kind === 'app'
                ? 'First time: log in to each AI site in that window. The logins are remembered.'
                : st.tabs?.length
                  ? `Open: ${[...new Set(st.tabs.map((t) => st.sites[t.site]?.label))].join(', ')}`
                  : 'AI tabs open automatically when you generate.'}
          </span>
        </>
      ) : isExt ? (
        <ExtensionSetup st={st} busy={busy} onOpen={() => doAction(() => api.bridgeExtSetup())} />
      ) : (
        <span className="flex items-center gap-1">
          <Info size={13} /> Chrome starts automatically when you generate.
          {!st.chromeFound && <b className="text-red-700"> Chrome not found — set CHROME_PATH in .env.</b>}
        </span>
      )}
      <span className="ml-auto flex items-center gap-1">
        {loginButton}
        <button className="btn btn-ghost btn-sm" onClick={refresh} title="Refresh">
          <RefreshCw size={12} />
        </button>
      </span>
    </div>
  );
}
