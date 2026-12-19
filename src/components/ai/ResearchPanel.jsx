// Google-dork research: runs advanced Google searches in your Chrome (extension), reads
// the best pages and PDFs, and saves everything as a source in the data lake. That source
// is then given to the AI, so notes and questions come from real exam material.
import { useEffect, useRef, useState } from 'react';
import { Search, Square, CircleCheck, FileText, Globe, RotateCcw } from 'lucide-react';
import { api } from '@/lib/api.js';
import { buildDorks } from '@/lib/dorks.js';
import { scopeTitle } from '@/lib/syllabus.js';
import { addItem } from '@/lib/store.js';
import { hasExtension, EXT_NEEDED } from '@/lib/extension.js';
import { researchInExtension } from '@/lib/research.js';
import { Alert, Spinner } from '@/components/ui/index.jsx';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fallback for developers running the app server with its own browser bridge.
async function researchOnServer(body, onJob, signal) {
  let j;
  try {
    j = (await api.bridgeResearch(body)).job;
  } catch (e) {
    if (/bridge is off|Cannot reach|Unknown API route|HTTP 404/i.test(e.message)) throw new Error(EXT_NEEDED);
    throw e;
  }
  onJob(j);
  while (!['done', 'error'].includes(j.state)) {
    if (signal.aborted) {
      await api.bridgeCancel(j.id).catch(() => {});
      throw new Error('Cancelled.');
    }
    await sleep(1500);
    j = (await api.bridgeJob(j.id)).job;
    onJob(j);
  }
  if (j.state === 'error') throw new Error(j.error);
  return j;
}

export default function ResearchPanel({ course, scope, type, onSource }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [edited, setEdited] = useState(false);
  const [perQuery, setPerQuery] = useState(3);
  const [maxPages, setMaxPages] = useState(8);
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(null);
  const stopRef = useRef(null);

  useEffect(() => {
    if (!edited) setText(buildDorks(course, scope, type).join('\n'));
  }, [course, scope, type, edited]);

  const busy = job && !['done', 'error'].includes(job.state);

  async function run() {
    setError('');
    setSaved(null);
    const queries = text.split('\n').map((s) => s.trim()).filter(Boolean);
    const ctrl = new AbortController();
    stopRef.current = ctrl;
    setJob({ state: 'running', step: 'Starting…' });
    try {
      const body = { queries, perQuery, maxPages };
      const onJob = (j) => setJob((old) => ({ ...old, ...j }));
      const j = hasExtension() ? await researchInExtension(body, { onJob, signal: ctrl.signal }) : await researchOnServer(body, onJob, ctrl.signal);
      setJob({ ...j, state: 'done' });
      const item = addItem({
        courseId: course.id,
        type: 'source',
        title: `Web research: ${scopeTitle(course, scope)} (${new Date().toLocaleDateString()})`,
        scope,
        data: { text: j.text, links: j.pages, queries },
      });
      setSaved(item);
      onSource?.(item.id);
    } catch (e) {
      setJob((old) => ({ ...old, state: 'error' }));
      setError(e.message);
    }
  }

  if (!open) {
    return (
      <button className="btn btn-sm" onClick={() => setOpen(true)} title="Find real PYQ papers, MCQ sets, notes and formula sheets with Google dorks">
        <Search size={13} /> Google-dork research (real papers & PDFs)
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Search size={14} className="text-navy-700" /> Google-dork research
        <span className="text-xs font-normal text-slate-500">— searches run in your Chrome; the pages and PDFs found are read and given to the AI.</span>
      </div>
      <textarea
        className="input h-32 font-mono text-[11.5px]"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setEdited(true);
        }}
        spellCheck={false}
      />
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1">
          Results per search
          <input type="number" min={1} max={6} className="input w-14 py-0.5" value={perQuery} onChange={(e) => setPerQuery(Number(e.target.value))} />
        </label>
        <label className="flex items-center gap-1">
          Pages to read
          <input type="number" min={1} max={20} className="input w-14 py-0.5" value={maxPages} onChange={(e) => setMaxPages(Number(e.target.value))} />
        </label>
        {edited && (
          <button className="text-navy-700 underline" onClick={() => setEdited(false)}>
            <RotateCcw size={11} className="inline" /> reset queries
          </button>
        )}
        <span className="ml-auto flex gap-2">
          {busy ? (
            <button className="btn btn-sm btn-danger" onClick={() => stopRef.current?.abort()}>
              <Square size={12} /> Stop
            </button>
          ) : (
            <button className="btn btn-sm btn-primary" onClick={run} disabled={!text.trim()}>
              <Search size={12} /> Run research
            </button>
          )}
        </span>
      </div>
      {busy && (
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Spinner size={13} /> {job.step}
        </div>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {saved && job?.pages?.length > 0 && (
        <div className="space-y-1 rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          <div className="flex items-center gap-1.5 font-semibold">
            <CircleCheck size={13} /> Saved as source “{saved.title}” ({job.chars.toLocaleString()} characters) and selected for the AI.
          </div>
          {job.pages.map((p, i) => (
            <a key={i} href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 truncate hover:underline">
              {p.pdf ? <FileText size={11} /> : <Globe size={11} />} {p.title} <span className="text-emerald-700/70">({p.chars.toLocaleString()})</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
