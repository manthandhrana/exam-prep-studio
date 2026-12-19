// "Very very deep" notes, part by part: one AI plans the outline, then every part is
// written as a full reply of its own (spread over all selected AIs), then joined into
// one document. Saved after every part, so nothing is lost if you stop.
// With `scopes` (several topics, "separately"), it does this for each topic in turn and
// saves one item per topic.
import { useRef, useState } from 'react';
import { WandSparkles, Square, RotateCcw, CircleCheck, CircleX } from 'lucide-react';
import { Alert, Spinner } from '@/components/ui/index.jsx';
import { buildOutlinePrompt, buildPartPrompt } from '@/lib/prompts.js';
import { extractJSON, normalizeDoc } from '@/lib/json.js';
import { similarity } from '@/lib/merge.js';
import { runTasks } from '@/lib/runner.js';
import { scopeTitle } from '@/lib/syllabus.js';
import { addItem, updateItem, getState } from '@/lib/store.js';
import { SITE_BY_ID } from '@/lib/constants.js';

const toStr = (v) => (v == null ? '' : String(v));

function parseOutline(text) {
  const { data } = extractJSON(text);
  const parts = (Array.isArray(data?.parts) ? data.parts : [])
    .map((p) => ({
      heading: toStr(p?.heading || p?.title || p),
      icon: toStr(p?.icon || 'book'),
      cover: (Array.isArray(p?.cover) ? p.cover : Array.isArray(p?.points) ? p.points : []).map(toStr).filter(Boolean),
    }))
    .filter((p) => p.heading);
  if (parts.length < 2) throw new Error('The plan had too few parts.');
  for (const p of parts) if (!p.cover.length) p.cover = [p.heading];
  return { title: toStr(data.title), subtitle: toStr(data.subtitle), tags: Array.isArray(data.tags) ? data.tags.map(toStr) : [], intro: toStr(data.intro), parts };
}

function parsePart(text) {
  const { data } = extractJSON(text);
  const doc = normalizeDoc({ title: 'part', sections: Array.isArray(data) ? data : data?.sections, lastMinute: data?.lastMinute });
  if (!doc.sections.length) throw new Error('The part came back empty or in the wrong format.');
  return doc;
}

export default function DeepDiveRunner({ course, scope, scopes, mode, language, extra, sources, web, sites, disabled, onSaved }) {
  const [, setTick] = useState(0);
  const st = useRef(null); // { outline, parts: [{status, site, step}], done: [], itemId, phase, error }
  const stop = useRef({ stopped: false });
  const render = () => setTick((t) => t + 1);
  const s = st.current;
  const busy = s && (s.phase === 'outline' || s.phase === 'parts');
  const list = scopes?.length ? scopes : [scope];
  const queue = useRef([]); // finished topics in a multi-topic run: [{ title, ok }]

  const optsFor = (sc) => ({ course, scope: sc, mode, language, extra, sources, web });

  function save() {
    const x = st.current;
    const scope = x.scope;
    const last = [];
    for (const d of x.done.filter(Boolean)) for (const f of d.lastMinute) if (!last.some((y) => similarity(y, f) >= 0.6)) last.push(f);
    const data = normalizeDoc({
      title: x.outline.title || scopeTitle(course, scope),
      subtitle: x.outline.subtitle || `${course.exam || course.name} | Very very deep notes`,
      tags: x.outline.tags,
      intro: x.outline.intro,
      sections: x.done.filter(Boolean).flatMap((d) => d.sections),
      lastMinute: last,
    });
    const fields = {
      courseId: course.id,
      type: 'notes',
      mode,
      depth: 'very-deep',
      language,
      scope,
      title: `Notes: ${scopeTitle(course, scope)} · Very very deep (${x.done.filter(Boolean).length}/${x.outline.parts.length} parts)`,
      data,
      sites: [...new Set(x.parts.filter((p) => p.status === 'done').map((p) => p.site))],
      report: { deepDive: true, parts: x.outline.parts.length },
      web,
    };
    if (!x.itemId) x.itemId = addItem(fields).id;
    else updateItem(x.itemId, fields);
  }

  async function runParts(indexes) {
    const x = st.current;
    x.phase = 'parts';
    render();
    await runTasks({
      tasks: indexes.map((i) => ({ id: `p${i}`, label: `Part ${i + 1}`, index: i, build: () => buildPartPrompt({ ...optsFor(x.scope), outline: x.outline, index: i }), parse: parsePart })),
      sites,
      stop: stop.current,
      chatReuse: 3,
      name: `Very deep notes: ${x.title || scopeTitle(course, x.scope)}`,
      onEvent: (ev) => {
        const p = x.parts[ev.task.index];
        if (ev.type === 'start') Object.assign(p, { status: 'running', site: ev.site, step: 'starting…' });
        if (ev.type === 'progress') Object.assign(p, { step: ev.step });
        if (ev.type === 'fail') Object.assign(p, { status: 'retry', step: ev.error });
        render();
      },
      onResult: (r) => {
        x.done[r.task.index] = r.data;
        Object.assign(x.parts[r.task.index], { status: 'done', site: r.site, step: `${r.data.sections.length} sections` });
        save();
        render();
      },
    });
    for (const p of x.parts) if (p.status !== 'done') p.status = 'failed';
    x.phase = 'finished';
    render();
    onSaved?.(getState().items.find((it) => it.id === x.itemId));
  }

  async function runOne(sc, n) {
    st.current = { phase: 'outline', step: 'Planning the parts…', parts: [], done: [], itemId: null, scope: sc, n, title: scopeTitle(course, sc) };
    render();
    const { results, failed } = await runTasks({
      tasks: [{ id: 'outline', label: 'Plan', build: () => buildOutlinePrompt(optsFor(sc)), parse: parseOutline }],
      sites,
      stop: stop.current,
      name: `Very deep notes: ${scopeTitle(course, sc)}`,
      onEvent: (ev) => {
        st.current.step = `${SITE_BY_ID[ev.site]?.label}: ${ev.step || (ev.type === 'fail' ? ev.error : ev.type)}`;
        render();
      },
    });
    if (!results.length) {
      st.current = { ...st.current, phase: 'error', error: failed[0]?.error || 'Could not make the plan.' };
      render();
      return false;
    }
    const outline = results[0].data;
    Object.assign(st.current, { outline, parts: outline.parts.map((p) => ({ heading: p.heading, status: 'pending', step: '' })), done: new Array(outline.parts.length).fill(null) });
    await runParts(outline.parts.map((_, i) => i));
    return st.current.parts.every((p) => p.status === 'done');
  }

  async function start() {
    stop.current = { stopped: false };
    queue.current = [];
    for (let i = 0; i < list.length && !stop.current.stopped; i++) {
      const ok = await runOne(list[i], i + 1);
      if (list.length > 1) queue.current = [...queue.current, { title: scopeTitle(course, list[i]), ok }];
    }
    render();
  }

  const failedIdx = s?.parts?.map((p, i) => (p.status === 'failed' ? i : -1)).filter((i) => i >= 0) || [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {busy ? (
          <button className="btn btn-danger" onClick={() => (stop.current.stopped = true)}>
            <Square size={14} /> Stop after the running parts
          </button>
        ) : (
          <button className="btn btn-primary" disabled={disabled || !sites.length} onClick={start}>
            <WandSparkles size={16} /> Write very very deep notes (part by part){list.length > 1 ? ` for ${list.length} topics, one by one` : ''}
          </button>
        )}
        {s?.phase === 'finished' && failedIdx.length > 0 && (
          <button className="btn btn-sm" onClick={() => runParts(failedIdx)}>
            <RotateCcw size={13} /> Retry {failedIdx.length} failed part{failedIdx.length > 1 ? 's' : ''}
          </button>
        )}
        <span className="text-xs text-slate-500">An outline first, then each part as its own full answer{sites.length > 1 ? `, spread over ${sites.length} AIs in parallel` : ''}.</span>
      </div>

      {(list.length > 1 || queue.current.length > 0) && (busy || queue.current.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {queue.current.map((q, i) => (
            <span key={i} className={`chip ${q.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
              {q.ok ? '✓' : '!'} {q.title}
            </span>
          ))}
          {busy && s?.n && (
            <span className="font-semibold text-navy-700">
              Topic {s.n}/{list.length}: {s.title}
            </span>
          )}
        </div>
      )}
      {s?.phase === 'outline' && (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Spinner size={14} /> {s.step}
        </div>
      )}
      {s?.phase === 'error' && <Alert tone="error">{s.error}</Alert>}

      {s?.parts?.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs font-semibold text-slate-500">
            {s.outline.title} — {s.done.filter(Boolean).length}/{s.parts.length} parts written
          </div>
          {s.parts.map((p, i) => (
            <div key={i} className="flex items-center gap-2 text-xs">
              {p.status === 'done' ? (
                <CircleCheck size={14} className="shrink-0 text-emerald-600" />
              ) : p.status === 'failed' ? (
                <CircleX size={14} className="shrink-0 text-red-500" />
              ) : p.status === 'running' || p.status === 'retry' ? (
                <Spinner size={13} className="shrink-0 text-navy-700" />
              ) : (
                <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300" />
              )}
              <span className="font-medium text-slate-800">
                {i + 1}. {p.heading}
              </span>
              {p.site && <span className="chip">{SITE_BY_ID[p.site]?.label}</span>}
              <span className="truncate text-slate-500">{p.step}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
