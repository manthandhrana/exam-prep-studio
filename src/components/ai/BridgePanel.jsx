// Shows whether this page can reach your AI chats through the free
// "Exam Prep Studio – AI bridge" Chrome extension, and how to add it (download → load once).
import { useEffect, useState } from 'react';
import { RefreshCw, LogIn, CircleCheck, Puzzle, Download, Copy, CircleAlert } from 'lucide-react';
import { api } from '@/lib/api.js';
import { useExtension, extOpen, isOlder, LATEST_EXT_VERSION, EXT_ZIP_URL } from '@/lib/extension.js';
import { Spinner, copyText } from '@/components/ui/index.jsx';
import { SITES } from '@/lib/constants.js';

function Step({ n, children }) {
  return (
    <li className="flex gap-2">
      <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-navy-900 text-[11px] font-bold text-white">{n}</span>
      <div className="pt-0.5">{children}</div>
    </li>
  );
}

export function InstallExtension({ update }) {
  return (
    <div className="w-full rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
      <div className="flex items-center gap-1.5 text-[13px] font-semibold">
        <Puzzle size={14} />
        {update ? `Update the AI bridge extension (you have v${update}, new: v${LATEST_EXT_VERSION})` : 'Add the free AI bridge extension to Chrome — one time, 2 minutes'}
      </div>
      <p className="mt-1 text-amber-900/90">
        It types your prompts into ChatGPT, DeepSeek, Claude and Gemini in <b>your own Chrome</b>, where you are already logged in, and brings
        the answers back here. No API keys, no passwords shared.
      </p>
      <ol className="mt-2 space-y-1.5">
        <Step n={1}>
          <a className="btn btn-sm btn-gold" href={EXT_ZIP_URL} download="exam-prep-extension.zip">
            <Download size={12} /> Download extension (.zip)
          </a>
          <span className="ml-2">
            Then right-click the zip → <b>Extract All</b>. Keep the <code>exam-prep-extension</code> folder (e.g. in Documents).
          </span>
        </Step>
        <Step n={2}>
          Open
          <button className="mx-1 inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 font-mono" title="Copy" onClick={() => copyText('chrome://extensions')}>
            chrome://extensions <Copy size={10} />
          </button>
          in a new tab (paste it in the address bar) and switch on <b>Developer mode</b> (top right).
        </Step>
        <Step n={3}>
          {update ? (
            <>
              Replace the old folder with the new one, then click the <b>reload ↻</b> button on the extension's card.
            </>
          ) : (
            <>
              Click <b>Load unpacked</b> and choose the <code>exam-prep-extension</code> folder.
            </>
          )}
        </Step>
        <Step n={4}>
          <button className="btn btn-sm" onClick={() => window.location.reload()}>
            <RefreshCw size={12} /> Reload this page
          </button>
          <span className="ml-2">This box turns green.</span>
        </Step>
      </ol>
      <p className="mt-2 text-amber-900/80">Works in Chrome, Edge and Brave on a computer. Log in once to the AI sites you want to use in the same browser.</p>
    </div>
  );
}

export default function BridgePanel() {
  const version = useExtension();
  const [server, setServer] = useState(null); // a developer's own server bridge, if any
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (version) return;
    let alive = true;
    api
      .bridgeStatus()
      .then((s) => alive && setServer(s.connected && s.kind !== 'extension' ? s : null))
      .catch(() => alive && setServer(null));
    return () => {
      alive = false;
    };
  }, [version]);

  async function openSites() {
    setBusy(true);
    setErr('');
    try {
      if (version) await extOpen(SITES.map((s) => s.url));
      else await api.bridgeLaunch(SITES.map((s) => s.id));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  const openButton = (
    <button className="btn btn-sm" disabled={busy} onClick={openSites} title="Opens every AI site in a tab so you can check you are logged in">
      {busy ? <Spinner size={12} /> : <LogIn size={12} />} Open AI sites
    </button>
  );

  if (!version && !server) return <InstallExtension />;

  const old = version && isOlder(version, LATEST_EXT_VERSION);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
        <span className="flex items-center gap-1 font-semibold">
          <CircleCheck size={13} /> {version ? `AI bridge extension v${version} connected` : `Connected to ${server.label || 'Chrome'}`}
        </span>
        <span className="opacity-80">Prompts open in a separate window of your Chrome, where you are already logged in.</span>
        <span className="ml-auto">{openButton}</span>
      </div>
      {err && (
        <div className="flex items-center gap-1.5 text-xs text-red-700">
          <CircleAlert size={13} /> {err}
        </div>
      )}
      {old && <InstallExtension update={version} />}
    </div>
  );
}
