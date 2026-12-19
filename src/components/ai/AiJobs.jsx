// "AI jobs": every prompt this page has running (or just finished), from any page — what it
// makes, on which AI, what it is doing right now. Per job: show its AI tab, read/copy the
// prompt, paste the answer yourself (when the AI answered but it is not picked up), stop.
// <AiJobs /> is the panel (Study studio); <AiJobsDock /> a corner button on every other page.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Activity, AppWindow, Check, ChevronDown, ChevronUp, CircleCheck, CircleX, ClipboardPaste, Copy, ExternalLink, FileText, Square } from 'lucide-react';
import { useJobs, cancelJob, pasteJobAnswer, clearFinished } from '@/lib/jobs.js';
import { extShow } from '@/lib/extension.js';
import { SITE_BY_ID } from '@/lib/constants.js';
import { Spinner, copyText } from '@/components/ui/index.jsx';

function useTick(on) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [on]);
}

const clock = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
};

async function showTab(job, setNote) {
  setNote('');
  if (job.extId) {
    const r = await extShow(job.extId).catch(() => null);
    if (r?.ok) return;
  }
  if (job.chatUrl) window.open(job.chatUrl, '_blank', 'noopener');
  else setNote('Its tab is not open yet (waiting for the job before it on the same AI). Look in the extra Chrome window with the AI tabs.');
}

function JobRow({ job }) {
  const [open, setOpen] = useState(''); // '' | 'prompt' | 'paste'
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const site = SITE_BY_ID[job.site];
  const running = job.state === 'running';
  const toggle = (what) => {
    setOpen(open === what ? '' : what);
    setNote('');
  };

  return (
    <div className="px-3 py-2.5 text-xs">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 w-[4.5rem] shrink-0 font-semibold" style={{ color: site?.color }}>
          {site?.label || job.site}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium text-slate-800" title={job.label}>
            {job.label}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-500">
            {running && (
              <>
                <Spinner size={12} className="text-navy-700" />
                <span className="text-slate-700">{job.step || 'Working…'}</span>
                <span>· {clock(Date.now() - job.startedAt)}</span>
              </>
            )}
            {job.state === 'done' && (
              <span className="flex items-center gap-1 text-emerald-700">
                <CircleCheck size={12} /> {job.pasted ? 'Answer pasted by you' : 'Answer received'}
                {job.chars ? ` · ${job.chars.toLocaleString()} chars` : ''} · took {clock(job.endedAt - job.startedAt)}
              </span>
            )}
            {job.state === 'error' && (
              <span className="flex items-start gap-1 text-red-700">
                <CircleX size={12} className="mt-0.5 shrink-0" /> {job.error}
              </span>
            )}
            {job.state === 'cancelled' && <span className="text-slate-500">Stopped after {clock(job.endedAt - job.startedAt)}</span>}
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap gap-1.5 pl-[5rem]">
        {running ? (
          <button className="btn btn-sm" onClick={() => showTab(job, setNote)} title="Bring this AI tab to the front to watch it write">
            <AppWindow size={12} /> Show tab
          </button>
        ) : (
          job.chatUrl && (
            <a className="btn btn-sm" href={job.chatUrl} target="_blank" rel="noreferrer">
              <ExternalLink size={12} /> Open chat
            </a>
          )
        )}
        <button className={`btn btn-sm ${open === 'prompt' ? 'bg-slate-100' : ''}`} onClick={() => toggle('prompt')}>
          <FileText size={12} /> Prompt
        </button>
        {running && (
          <>
            <button className={`btn btn-sm ${open === 'paste' ? 'bg-slate-100' : ''}`} onClick={() => toggle('paste')} title="The AI answered but it is not picked up? Paste its answer here.">
              <ClipboardPaste size={12} /> Paste answer
            </button>
            <button className="btn btn-sm btn-danger" onClick={() => cancelJob(job.id)}>
              <Square size={11} /> Stop
            </button>
          </>
        )}
      </div>

      {note && <p className="mt-1.5 pl-[5rem] text-amber-700">{note}</p>}

      {open === 'prompt' && (
        <div className="mt-2 space-y-1.5 pl-[5rem]">
          <textarea readOnly className="input h-36 font-mono text-[11px]" value={job.prompt || ''} />
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="btn btn-sm"
              onClick={async () => {
                await copyText(job.prompt || '');
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy prompt'}
            </button>
            <span className="text-slate-500">Paste it into any AI chat yourself, then bring the answer back with “Paste answer”.</span>
          </div>
        </div>
      )}

      {open === 'paste' && running && (
        <div className="mt-2 space-y-1.5 pl-[5rem]">
          <p className="text-slate-500">
            Copy the AI’s full answer (the copy button under it in the {site?.label || 'AI'} tab) and paste it here. The automatic run stops and this answer is used.
          </p>
          <textarea autoFocus className="input h-36 font-mono text-[11px]" placeholder="Paste the full answer here…" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex justify-end gap-2">
            <button className="btn btn-sm" onClick={() => toggle('paste')}>
              Cancel
            </button>
            <button
              className="btn btn-sm btn-primary"
              disabled={!text.trim()}
              onClick={() => {
                const why = pasteJobAnswer(job.id, text);
                setNote(why);
                if (!why) {
                  setText('');
                  setOpen('');
                }
              }}
            >
              <Check size={12} /> Use this answer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AiJobs({ className = '', showEmpty = true }) {
  const jobs = useJobs();
  const running = jobs.filter((j) => j.state === 'running');
  const finished = jobs.filter((j) => j.state !== 'running');
  useTick(running.length > 0);
  if (!jobs.length && !showEmpty) return null;

  return (
    <div className={`rounded-lg border border-slate-200 bg-white ${className}`}>
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2">
        <Activity size={14} className={running.length ? 'text-navy-700' : 'text-slate-400'} />
        <span className="text-sm font-semibold text-slate-800">AI jobs</span>
        <span className="text-xs text-slate-500">
          {running.length ? `${running.length} running` : 'nothing running'}
          {finished.length ? ` · ${finished.length} finished` : ''}
        </span>
        {finished.length > 0 && (
          <button className="btn btn-ghost btn-sm ml-auto text-xs" onClick={clearFinished}>
            Clear finished
          </button>
        )}
      </div>
      {jobs.length === 0 ? (
        <p className="px-3 py-3 text-xs text-slate-500">
          Every prompt you start — here, in very deep notes, the MCQ mega bank or the syllabus — shows up here while it runs: which AI, what it is doing, and how long it has taken.
        </p>
      ) : (
        <div className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
          {[...running, ...finished].map((j) => (
            <JobRow key={j.id} job={j} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Corner button on every page except the Study studio (which shows the panel itself). */
export function AiJobsDock() {
  const jobs = useJobs();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const running = jobs.filter((j) => j.state === 'running').length;
  if (!jobs.length || /\/studio\/?$/.test(pathname)) return null;
  return (
    <div className="no-print fixed right-4 bottom-4 z-40 flex flex-col items-end gap-2">
      {open && <AiJobs className="w-[min(34rem,calc(100vw-2rem))] shadow-xl" />}
      <button className={`btn shadow-lg ${running ? 'btn-primary' : 'bg-white'}`} onClick={() => setOpen((o) => !o)}>
        {running ? <Spinner size={14} /> : <Activity size={14} />}
        {running ? `AI: ${running} running` : 'AI jobs'}
        {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </button>
    </div>
  );
}
