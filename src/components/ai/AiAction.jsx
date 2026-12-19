// "Generate" button for one or several AI sites at once.
// Browser mode: every selected site gets the prompt in its own tab (parallel), with
// live progress, per-site retry and "Continue" for cut-off answers.
// Manual mode: copy the prompt, paste one or more answers back.
// "Paste answer" on a site's row: the AI answered but the answer could not be read
// automatically — copy it from the AI tab and paste it here.
// onDone(results, { runId }) receives every successful answer: [{ site, data, text, chatUrl }].
import { useRef, useState, useEffect } from 'react';
import { Sparkles, Square, Copy, ExternalLink, RotateCcw, FastForward, Check, CircleCheck, CircleX, Plus, ClipboardPaste } from 'lucide-react';
import { runOnSite, runAndParse, CONTINUE_PROMPT, joinContinuation } from '@/lib/ai.js';
import { manualText } from '@/lib/prompts.js';
import { useSettings } from '@/lib/settings.js';
import { SITES, SITE_BY_ID, siteForUrl } from '@/lib/constants.js';
import { Alert, Modal, Spinner, copyText } from '@/components/ui/index.jsx';

// jobLabel: what is being made, for the "AI jobs" panel (string, or a function called at start).
export default function AiAction({ buildRequest, parse, onDone, chatUrl = '', label = 'Generate', jobLabel, disabled, className = '' }) {
  const s = useSettings();
  const [runs, setRuns] = useState({}); // site -> { state, step, chars, error, text, chatUrl, data }
  const runsRef = useRef({});
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [manual, setManual] = useState(null); // { text }
  const [pasted, setPasted] = useState('');
  const [pasteSite, setPasteSite] = useState(s.sites[0]);
  const [copied, setCopied] = useState(false);
  const [pasteFor, setPasteFor] = useState(''); // site whose answer is being pasted by hand
  const [pasteText, setPasteText] = useState('');
  const ctrlsRef = useRef({}); // site -> AbortController
  const reqRef = useRef(null);
  const runIdRef = useRef(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const jobLabelRef = useRef('');

  const running = Object.values(runs).some((r) => r.state === 'running');

  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running]);

  function patch(site, p) {
    runsRef.current = { ...runsRef.current, [site]: { ...runsRef.current[site], ...p } };
    setRuns(runsRef.current);
  }

  function emitDone() {
    const ok = Object.entries(runsRef.current)
      .filter(([, r]) => r.state === 'done')
      .map(([site, r]) => ({ site, data: r.data, text: r.text, chatUrl: r.chatUrl }));
    // runId lets the caller update the item it already saved when a site is retried/continued.
    if (ok.length) onDoneRef.current(ok, { runId: runIdRef.current });
  }

  function accept(site, text, chatUrlOut, byHand = false) {
    try {
      const data = parse(text);
      patch(site, { state: 'done', text, chatUrl: chatUrlOut, data, error: '', pasted: byHand });
      return true;
    } catch (e) {
      patch(site, { state: 'error', text, chatUrl: chatUrlOut, error: e.message, parseError: true });
      return false;
    }
  }

  async function runSite(site, req, signal, continuing = false) {
    const prev = runsRef.current[site] || {};
    patch(site, { state: 'running', step: 'Starting…', chars: 0, error: '', pasted: false });
    // Once an answer was pasted by hand for this site, the automatic run no longer counts.
    const byHand = () => runsRef.current[site]?.pasted;
    const progress = (p) => !byHand() && patch(site, { step: p.step, chars: p.chars });
    const name = jobLabelRef.current || label;
    try {
      if (continuing) {
        const out = await runOnSite(site, { prompt: CONTINUE_PROMPT, raw: true, chatUrl: prev.chatUrl }, { signal, onProgress: progress, label: `${name} — continue` });
        if (!byHand()) accept(site, joinContinuation(prev.text, out.text), out.chatUrl);
      } else {
        // Unreadable JSON → the same chat is asked once to continue / resend it in a code block.
        const out = await runAndParse(site, { ...req, chatUrl: siteForUrl(chatUrl) === site ? chatUrl : undefined }, parse, { signal, onProgress: progress, label: name });
        if (!byHand()) patch(site, { state: 'done', text: out.text, chatUrl: out.chatUrl, data: out.data, error: '', pasted: Boolean(out.pasted) });
      }
    } catch (e) {
      if (!byHand()) patch(site, { state: 'error', error: e.message, chatUrl: e.chatUrl || prev.chatUrl, text: e.text || prev.text, parseError: Boolean(e.parseError) });
    }
  }

  async function go() {
    setError('');
    let req;
    try {
      req = await buildRequest();
    } catch (e) {
      setError(e.message);
      return;
    }
    reqRef.current = req;
    jobLabelRef.current = (typeof jobLabel === 'function' ? jobLabel() : jobLabel) || label;
    runIdRef.current += 1;
    if (s.engine === 'manual') {
      runsRef.current = {};
      setRuns({});
      setPasteSite(s.sites[0]);
      setManual({ text: manualText(req) });
      setPasted('');
      return;
    }
    ctrlsRef.current = Object.fromEntries(s.sites.map((site) => [site, new AbortController()]));
    runsRef.current = {};
    setRuns({});
    setPasteFor('');
    await Promise.all(s.sites.map((site) => runSite(site, req, ctrlsRef.current[site].signal)));
    emitDone();
  }

  async function retry(site, continuing) {
    const ctrl = new AbortController();
    ctrlsRef.current = { ...ctrlsRef.current, [site]: ctrl };
    if (pasteFor === site) setPasteFor('');
    await runSite(site, reqRef.current, ctrl.signal, continuing);
    emitDone();
  }

  function takePasted(site) {
    const r = runsRef.current[site] || {};
    if (!accept(site, pasteText, r.chatUrl || '', true)) return; // the row shows why it could not be read
    ctrlsRef.current[site]?.abort('pasted'); // stop waiting for that site
    setPasteFor('');
    setPasteText('');
    emitDone();
  }

  function addPasted(closeAfter) {
    if (pasted.trim()) {
      const ok = accept(pasteSite, pasted, '');
      if (ok) {
        setPasted('');
        const rest = s.sites.filter((x) => !runsRef.current[x]);
        if (rest.length) setPasteSite(rest[0]);
      }
      if (!ok) return;
    }
    if (closeAfter) {
      setManual(null);
      emitDone();
    }
  }

  const sitesShown = Object.keys(runs);

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={disabled || running} onClick={go}>
          {running ? <Spinner size={15} /> : <Sparkles size={16} />} {label}
          <span className="ml-1 rounded bg-white/15 px-1.5 text-[11px] font-normal">
            {s.engine === 'manual' ? 'manual' : s.sites.map((x) => SITE_BY_ID[x]?.label).join(' + ')}
          </span>
        </button>
        {running && (
          <>
            <span className="text-xs text-slate-500">{elapsed}s · long notes can take 1–4 min</span>
            <button className="btn btn-sm btn-danger" onClick={() => Object.values(ctrlsRef.current).forEach((c) => c.abort())}>
              <Square size={12} /> Cancel
            </button>
          </>
        )}
      </div>

      {sitesShown.length > 0 && s.engine === 'browser' && (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {sitesShown.map((site) => {
            const r = runs[site];
            const meta = SITE_BY_ID[site];
            return (
              <div key={site} className="px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                <span className="w-20 font-semibold" style={{ color: meta?.color }}>
                  {meta?.label}
                </span>
                {r.state === 'running' && (
                  <>
                    <Spinner size={13} className="text-navy-700" />
                    <span className="text-slate-600">{r.step}</span>
                  </>
                )}
                {r.state === 'done' && (
                  <span className="flex items-center gap-1 text-emerald-700">
                    <CircleCheck size={13} /> {r.pasted ? 'Answer pasted' : 'Answer received'} ({(r.text || '').length.toLocaleString()} chars)
                  </span>
                )}
                {r.state === 'error' && (
                  <>
                    <span className="flex min-w-0 flex-1 items-start gap-1 text-red-700">
                      <CircleX size={13} className="mt-0.5 shrink-0" /> {r.error}
                    </span>
                    <button className="btn btn-sm" onClick={() => retry(site, false)}>
                      <RotateCcw size={12} /> Retry
                    </button>
                    {r.parseError && r.chatUrl && (
                      <button className="btn btn-sm btn-gold" onClick={() => retry(site, true)}>
                        <FastForward size={12} /> Continue
                      </button>
                    )}
                  </>
                )}
                {(r.state === 'error' || r.state === 'running') && (
                  <button
                    className="btn btn-sm"
                    title={`${meta?.label} answered but it is not picked up? Copy the answer from its tab and paste it here.`}
                    onClick={() => {
                      setPasteFor(pasteFor === site ? '' : site);
                      setPasteText('');
                    }}
                  >
                    <ClipboardPaste size={12} /> Paste answer
                  </button>
                )}
                {r.chatUrl && (
                  <a className="ml-auto text-slate-400 hover:text-navy-700" href={r.chatUrl} target="_blank" rel="noreferrer" title="Open this chat">
                    <ExternalLink size={12} />
                  </a>
                )}
                </div>
                {pasteFor === site && (
                  <div className="mt-2 space-y-2">
                    <p className="text-slate-500">
                      In the {meta?.label} tab, click the copy button under the answer (or select the whole answer and copy it), then paste it here.
                    </p>
                    <textarea
                      autoFocus
                      className="input h-40 font-mono text-xs"
                      placeholder={`Paste ${meta?.label}'s full answer here…`}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <button className="btn btn-sm" onClick={() => setPasteFor('')}>
                        Cancel
                      </button>
                      <button className="btn btn-sm btn-primary" disabled={!pasteText.trim()} onClick={() => takePasted(site)}>
                        <Check size={12} /> Use this answer
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      <Modal open={Boolean(manual)} onClose={() => setManual(null)} title="Manual mode — copy, paste, done" wide>
        {manual && (
          <div className="space-y-3">
            <p className="muted">1. Copy the prompt. 2. Paste it into one or more AI chats. 3. Paste each full reply below (add as many as you like).</p>
            <textarea readOnly className="input h-32 font-mono text-xs" value={manual.text} />
            <div className="flex flex-wrap gap-2">
              <button
                className="btn"
                onClick={async () => {
                  await copyText(manual.text);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy prompt'}
              </button>
              {SITES.map((p) => (
                <a key={p.id} className="btn" href={p.url} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} /> {p.label}
                </a>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="label mb-0">Answer from</span>
              <select className="input w-auto py-1" value={pasteSite} onChange={(e) => setPasteSite(e.target.value)}>
                {SITES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
              {Object.entries(runs).map(([site, r]) => (
                <span key={site} className={`chip ${r.state === 'done' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
                  {SITE_BY_ID[site]?.label}: {r.state === 'done' ? 'added' : r.error}
                </span>
              ))}
            </div>
            <textarea className="input h-48 font-mono text-xs" placeholder="Paste the AI's reply here (JSON)…" value={pasted} onChange={(e) => setPasted(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button className="btn" disabled={!pasted.trim()} onClick={() => addPasted(false)}>
                <Plus size={14} /> Add & paste another
              </button>
              <button className="btn btn-primary" disabled={!pasted.trim() && !Object.values(runs).some((r) => r.state === 'done')} onClick={() => addPasted(true)}>
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
