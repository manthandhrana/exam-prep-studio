// Study studio: choose mode + scope + content type, ask one or several AI sites
// (AI bridge extension in your Chrome), compare & merge their answers, save to the data lake.
import { useEffect, useMemo, useState } from 'react';
import { useOutletContext, useSearchParams, Link } from 'react-router-dom';
import { Globe, Layers, CircleCheck, Scale, ExternalLink, Printer, ListOrdered, Square } from 'lucide-react';
import EngineBar from '@/components/ai/EngineBar.jsx';
import AiAction from '@/components/ai/AiAction.jsx';
import DeepDiveRunner from '@/components/ai/DeepDiveRunner.jsx';
import AiJobs from '@/components/ai/AiJobs.jsx';
import ResearchPanel from '@/components/ai/ResearchPanel.jsx';
import ScopePicker from '@/components/course/ScopePicker.jsx';
import ItemContent from '@/components/content/ItemContent.jsx';
import Icon from '@/components/ui/Icon.jsx';
import { Alert, Field, Segmented, Spinner, Toggle } from '@/components/ui/index.jsx';
import { MODES, TYPES, TYPE_BY_ID, DEPTHS, DIFFICULTIES, FORMATS, SITE_BY_ID } from '@/lib/constants.js';
import { buildPrompt, buildJudgePrompt } from '@/lib/prompts.js';
import { extractJSON, normalizeFor, isEmptyResult } from '@/lib/json.js';
import { mergeResults } from '@/lib/merge.js';
import { runOnSite, runAndParse } from '@/lib/ai.js';
import { scopeTitle, findChapter } from '@/lib/syllabus.js';
import { addItem, updateItem, useStore } from '@/lib/store.js';
import { useSettings } from '@/lib/settings.js';

const STUDY_TYPES = TYPES.filter((t) => !t.hidden);

function parserFor(type) {
  const kind = TYPE_BY_ID[type].kind;
  return (text) => {
    const { data } = extractJSON(text);
    const norm = normalizeFor(kind, data);
    if (isEmptyResult(kind, norm)) throw new Error('The answer was empty or in the wrong format.');
    return norm;
  };
}

export default function StudioPage() {
  const { course } = useOutletContext();
  const [params] = useSearchParams();
  const settings = useSettings();
  const sources = useStore((s) => s.items.filter((i) => i.courseId === course.id && i.type === 'source'));

  const [mode, setMode] = useState(params.get('mode') || 'scratch');
  const [scope, setScope] = useState(() => {
    const ch = params.get('chapter') || course.units[0]?.chapters[0]?.id || '';
    const t = params.get('topic') || findChapter(course, ch)?.chapter.topics[0]?.id;
    return { chapterIds: ch ? [ch] : [], topicIds: t ? [t] : [] };
  });
  const [type, setType] = useState(params.get('type') || 'notes');
  const [depth, setDepth] = useState('deep');
  const [difficulty, setDifficulty] = useState('mixed');
  const [count, setCount] = useState(15);
  const [formats, setFormats] = useState([]);
  const [web, setWeb] = useState(false);
  const [extra, setExtra] = useState('');
  const [sourceIds, setSourceIds] = useState([]);
  const [sourceText, setSourceText] = useState('');
  const [chatUrl, setChatUrl] = useState('');
  const [batch, setBatch] = useState(false);
  const [deepDive, setDeepDive] = useState(true);
  const [split, setSplit] = useState('each'); // several topics: 'each' = one item per topic, 'together' = one item for all

  const [result, setResult] = useState(null); // { item, variants, report }
  const [tab, setTab] = useState('final');
  const [judging, setJudging] = useState(null);
  const [batchState, setBatchState] = useState(null);

  // Topic-from-scratch works on one topic; others on chapters.
  useEffect(() => {
    if (mode === 'scratch' && !scope.topicIds?.length) {
      const ch = findChapter(course, scope.chapterIds?.[0]);
      if (ch?.chapter.topics[0]) setScope({ chapterIds: [ch.chapter.id], topicIds: [ch.chapter.topics[0].id] });
    }
    if (mode !== 'scratch' && scope.topicIds?.length) setScope((s) => ({ ...s, topicIds: [] }));
    if (mode === 'revision' && params.get('type') === null) setType('quicksheet');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const tdef = TYPE_BY_ID[type];
  const isQ = tdef.kind === 'questions';
  const scopeReady = mode === 'scratch' ? scope.topicIds?.length > 0 : scope.chapterIds?.length > 0;
  const multiTopic = mode === 'scratch' && scope.topicIds?.length > 1;
  const deepDiveOn = type === 'notes' && depth === 'very-deep' && deepDive && settings.engine !== 'manual';
  // One item per topic, made one after another: the chosen topics (scratch), or every topic of the chapter (batch).
  const batchScopes =
    multiTopic && split === 'each'
      ? scope.topicIds.map((id) => ({ chapterIds: scope.chapterIds, topicIds: [id] }))
      : batch && (mode === 'chapter' || mode === 'revision')
        ? (findChapter(course, scope.chapterIds?.[0])?.chapter.topics || []).map((t) => ({ chapterIds: [scope.chapterIds[0]], topicIds: [t.id] }))
        : null;

  const sourceMaterial = useMemo(
    () => [...sources.filter((s) => sourceIds.includes(s.id)).map((s) => `# ${s.title}\n${s.data?.text || ''}`), sourceText].filter(Boolean).join('\n\n'),
    [sources, sourceIds, sourceText]
  );

  function requestFor(sc) {
    return buildPrompt({
      course,
      scope: sc,
      mode,
      type,
      depth,
      difficulty,
      count,
      formats,
      language: settings.language,
      extra,
      sources: sourceMaterial,
      web,
    });
  }

  function titleFor(sc) {
    const bits = [scopeTitle(course, sc)];
    if (tdef.kind === 'doc' && type === 'notes') bits.push(DEPTHS.find((d) => d.id === depth)?.label);
    if (isQ && difficulty !== 'mixed') bits.push(difficulty.replace('-', ' '));
    return `${tdef.short}: ${bits.filter(Boolean).join(' · ')}`;
  }

  function itemFields(results, sc) {
    const variants = results.map((r) => ({ site: r.site, data: r.data, chatUrl: r.chatUrl }));
    const { data, report } = mergeResults(tdef.kind, variants);
    return {
      variants,
      report,
      fields: {
        courseId: course.id,
        type,
        mode,
        depth: type === 'notes' ? depth : undefined,
        difficulty: isQ ? difficulty : undefined,
        language: settings.language,
        scope: sc,
        title: titleFor(sc),
        data,
        sites: variants.map((v) => v.site),
        variants: variants.length > 1 ? variants : undefined,
        report,
        chatUrls: Object.fromEntries(variants.filter((v) => v.chatUrl).map((v) => [v.site, v.chatUrl])),
        web,
      },
    };
  }

  function saveResults(results, sc) {
    const { variants, report, fields } = itemFields(results, sc);
    return { item: addItem(fields), variants, report };
  }

  async function runJudge() {
    const judge = settings.judge;
    if (!judge || !result) return;
    setJudging({ step: 'Starting…' });
    try {
      const req = buildJudgePrompt({
        course,
        type,
        language: settings.language,
        answers: result.variants.map((v) => ({ label: SITE_BY_ID[v.site]?.label || v.site, data: v.data })),
      });
      const out = await runOnSite(judge, req, { onProgress: (p) => setJudging(p), label: `Final review & merge: ${result.item.title}` });
      const data = parserFor(type)(out.text);
      const report = { ...result.report, judge, judgeChat: out.chatUrl };
      updateItem(result.item.id, { data, report });
      setResult((r) => ({ ...r, item: { ...r.item, data, report }, report }));
      setTab('final');
      setJudging(null);
    } catch (e) {
      setJudging({ error: e.message });
    }
  }

  async function runBatch(scopes) {
    if (!scopes?.length) return;
    const stop = { stopped: false };
    setBatchState({ stop, done: [], current: null, total: scopes.length });
    const parse = parserFor(type);
    for (const [i, sc] of scopes.entries()) {
      if (stop.stopped) break;
      const name = scopeTitle(course, sc);
      setBatchState((b) => ({ ...b, current: name, step: '' }));
      const req = requestFor(sc);
      const results = [];
      await Promise.all(
        settings.sites.map(async (site) => {
          try {
            // A cut-off answer is continued in the same chat (instead of keeping half of it).
            const out = await runAndParse(site, req, parse, {
              label: `${titleFor(sc)} (topic ${i + 1}/${scopes.length})`,
              onProgress: (p) => setBatchState((b) => ({ ...b, step: `${SITE_BY_ID[site].label}: ${p.step}` })),
            });
            results.push({ site, data: out.data, chatUrl: out.chatUrl });
          } catch {
            /* skipped for this topic */
          }
        })
      );
      const saved = results.length ? saveResults(results, sc).item : null;
      setBatchState((b) => ({ ...b, done: [...b.done, { topic: name, item: saved }] }));
    }
    setBatchState((b) => ({ ...b, current: null, finished: true }));
  }

  const shown = tab === 'final' ? result?.item.data : result?.variants.find((v) => v.site === tab)?.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Study studio</h1>
        <p className="muted mt-1">Pick how you want to study, what to make, and which AIs to ask. Everything is saved to your data lake automatically.</p>
      </div>

      <div className="card space-y-5 p-5">
        {/* 1. Mode */}
        <div>
          <div className="label">1 · How do you want to study?</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`rounded-lg border p-3 text-left transition ${mode === m.id ? 'border-navy-700 bg-navy-700 text-white shadow' : 'border-slate-200 bg-white hover:border-navy-600/50'}`}
              >
                <div className="text-sm font-semibold">{m.label}</div>
                <div className={`mt-0.5 text-xs ${mode === m.id ? 'text-slate-300' : 'text-slate-500'}`}>{m.hint}</div>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Scope */}
        <div>
          <div className="label">2 · {mode === 'scratch' ? 'Which topic?' : mode === 'multi' ? 'Which chapters?' : 'Which chapter?'}</div>
          <ScopePicker course={course} mode={mode} scope={scope} onChange={setScope} />
          {multiTopic && (
            <div className="mt-3 space-y-1">
              <Segmented
                value={split}
                onChange={setSplit}
                options={[
                  { id: 'each', label: `Separately: one per topic (${scope.topicIds.length})` },
                  { id: 'together', label: `Together: all ${scope.topicIds.length} topics in one` },
                ]}
              />
              <p className="text-xs text-slate-500">
                {split === 'each'
                  ? 'Every topic gets its own full AI answer and is saved as its own item, one after another — the deepest result.'
                  : 'One AI answer covers all the chosen topics — quicker, but less depth per topic.'}
              </p>
            </div>
          )}
          {(mode === 'chapter' || mode === 'revision') && (
            <div className="mt-2">
              <Toggle checked={batch} onChange={setBatch} label="Batch: make one item per topic of this chapter" hint="Runs topic after topic and saves each one — good for building the full data lake overnight." />
            </div>
          )}
        </div>

        {/* 3. Type */}
        <div>
          <div className="label">3 · What should the AI make?</div>
          <div className="flex flex-wrap gap-2">
            {STUDY_TYPES.map((t) => (
              <button
                key={t.id}
                onClick={() => setType(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                  type === t.id ? 'border-transparent text-white shadow-sm' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
                style={type === t.id ? { background: t.color } : undefined}
              >
                <Icon name={t.icon} size={14} /> {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4. Options */}
        <div className="grid gap-4 lg:grid-cols-2">
          {type === 'notes' && (
            <Field label="Depth">
              <Segmented value={depth} onChange={setDepth} options={DEPTHS} />
              {depth === 'very-deep' && (
                <div className="mt-2">
                  <Toggle
                    checked={deepDive}
                    onChange={setDeepDive}
                    label="Part by part (recommended)"
                    hint="An outline first, then every part as its own full AI answer. Much deeper than one reply can be."
                  />
                </div>
              )}
            </Field>
          )}
          {(isQ || type === 'problems' || type === 'formulas') && (
            <Field label="Difficulty">
              <Segmented value={difficulty} onChange={setDifficulty} options={[{ id: 'mixed', label: 'Mixed' }, ...DIFFICULTIES]} />
            </Field>
          )}
          {tdef.kind !== 'doc' && (
            <Field label={type === 'cases' ? 'Number of cases' : 'How many'}>
              <input type="number" min={1} max={type === 'cases' ? 6 : 60} className="input w-28" value={count} onChange={(e) => setCount(Number(e.target.value))} />
            </Field>
          )}
          {isQ && (
            <Field label="Question formats (none = mix of all)">
              <div className="flex flex-wrap gap-1.5">
                {FORMATS.map((f) => {
                  const on = formats.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      onClick={() => setFormats(on ? formats.filter((x) => x !== f.id) : [...formats, f.id])}
                      className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </Field>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <Toggle
              checked={web}
              onChange={setWeb}
              label={
                <span className="inline-flex items-center gap-1">
                  <Globe size={13} /> Online research
                </span>
              }
              hint="Asks the AI to search the web (verify facts, find real PYQs). Best with Perplexity, Gemini or Copilot."
            />
            <ResearchPanel course={course} scope={scope} type={type} onSource={(id) => setSourceIds((ids) => [...ids, id])} />
            <Field label="Extra instructions (optional)">
              <input className="input" placeholder="e.g. focus on numericals, add Gujarat-specific examples…" value={extra} onChange={(e) => setExtra(e.target.value)} />
            </Field>
          </div>
          <Field label="Source material from your data lake (optional)" hint="Grounds the AI in your official notes / PYQ papers. Add sources on the Data lake page.">
            {sources.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {sources.map((s) => {
                  const on = sourceIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      onClick={() => setSourceIds(on ? sourceIds.filter((x) => x !== s.id) : [...sourceIds, s.id])}
                      className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-slate-700 bg-slate-700 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
                    >
                      {s.title}
                    </button>
                  );
                })}
              </div>
            )}
            <textarea className="input h-16 text-xs" placeholder="…or paste text here" value={sourceText} onChange={(e) => setSourceText(e.target.value)} />
          </Field>
        </div>

        {/* 5. AI */}
        <div className="space-y-3 rounded-lg bg-slate-50 p-4">
          <div className="label mb-0">4 · Ask the AI</div>
          <EngineBar showJudge chatUrl={chatUrl} onChatUrl={setChatUrl} />
          {batchScopes && !deepDiveOn ? (
            batchState && !batchState.finished ? (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-navy-600/30 bg-white px-3 py-2 text-sm">
                <Spinner className="text-navy-700" />
                <span>
                  Topic {batchState.done.length + 1}/{batchState.total}: <b>{batchState.current}</b> <span className="text-xs text-slate-500">{batchState.step}</span>
                </span>
                <button
                  className="btn btn-sm btn-danger ml-auto"
                  onClick={() => {
                    batchState.stop.stopped = true;
                  }}
                >
                  <Square size={12} /> Stop after this topic
                </button>
              </div>
            ) : (
              <button className="btn btn-primary" disabled={!scopeReady || !batchScopes.length || settings.engine === 'manual'} onClick={() => runBatch(batchScopes)}>
                <ListOrdered size={16} /> Generate {tdef.short.toLowerCase()} for {batchScopes.length} topics, one by one
              </button>
            )
          ) : deepDiveOn ? (
            <DeepDiveRunner
              course={course}
              scope={scope}
              scopes={batchScopes || undefined}
              mode={mode}
              language={settings.language}
              extra={extra}
              sources={sourceMaterial}
              web={web}
              sites={settings.sites}
              disabled={!scopeReady}
              onSaved={(item) => {
                if (item) {
                  setResult({ item, variants: [], report: item.report || {} });
                  setTab('final');
                }
              }}
            />
          ) : (
            <AiAction
              label={`Generate ${tdef.short}`}
              jobLabel={() => titleFor(scope)}
              disabled={!scopeReady}
              chatUrl={chatUrl}
              buildRequest={() => requestFor(scope)}
              parse={parserFor(type)}
              onDone={(results, { runId }) => {
                if (result && result.runId === runId) {
                  // Same run, one more site finished (retry / continue): update the saved item.
                  const { variants, report, fields } = itemFields(results, result.item.scope);
                  updateItem(result.item.id, fields);
                  setResult({ ...result, item: { ...result.item, ...fields }, variants, report });
                } else {
                  setResult({ ...saveResults(results, scope), runId });
                }
                setTab('final');
              }}
            />
          )}
          {batchScopes && settings.engine === 'manual' && (
            <Alert tone="warn">One-by-one mode needs the automatic browser mode (AI bridge extension){multiTopic ? ' — or choose “Together”.' : '.'}</Alert>
          )}
          {batchState?.done.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {batchState.done.map((d, i) =>
                d.item ? (
                  <Link key={i} to={`../library/${d.item.id}`} className="chip border-emerald-200 bg-emerald-50 text-emerald-800">
                    <CircleCheck size={11} /> {d.topic}
                  </Link>
                ) : (
                  <span key={i} className="chip border-red-200 bg-red-50 text-red-700">
                    ✗ {d.topic}
                  </span>
                )
              )}
            </div>
          )}
          {/* Every AI prompt running right now (from this page or any other), with its controls */}
          <AiJobs className="no-print" />
        </div>
      </div>

      {result && (
        <div className="space-y-4">
          <div className="no-print card flex flex-wrap items-center gap-3 p-3">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
              <CircleCheck size={16} /> Saved: {result.item.title}
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <Link className="btn btn-sm" to={`../library/${result.item.id}`}>
                <ExternalLink size={13} /> Open
              </Link>
              <button className="btn btn-sm" onClick={() => window.print()}>
                <Printer size={13} /> Save as PDF
              </button>
            </div>
          </div>

          {result.variants.length > 1 && (
            <div className="no-print card space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Layers size={16} className="text-navy-700" />
                <span className="font-semibold">Multi-AI analysis</span>
                {result.report.base && <span className="chip">Base: {SITE_BY_ID[result.report.base]?.label} (most complete)</span>}
                {result.report.addedSections > 0 && <span className="chip">+{result.report.addedSections} sections from others</span>}
                {result.report.duplicates > 0 && <span className="chip">{result.report.duplicates} duplicates removed</span>}
                {result.report.conflicts > 0 && <span className="chip border-amber-200 bg-amber-50 text-amber-800">{result.report.conflicts} answer-key conflicts — check them</span>}
                {result.report.judge && <span className="chip border-violet-200 bg-violet-50 text-violet-800">Final reviewed by {SITE_BY_ID[result.report.judge]?.label}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  size="sm"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { id: 'final', label: 'Final (merged)' },
                    ...result.variants.map((v) => ({ id: v.site, label: `${SITE_BY_ID[v.site]?.label} · ${result.report.perSite?.[v.site] || ''}` })),
                  ]}
                />
                {settings.judge ? (
                  judging && !judging.error ? (
                    <span className="flex items-center gap-1.5 text-xs text-slate-600">
                      <Spinner size={13} /> {SITE_BY_ID[settings.judge]?.label} reviewing… {judging.step}
                    </span>
                  ) : (
                    <button className="btn btn-sm btn-gold" onClick={runJudge}>
                      <Scale size={13} /> Final review & merge by {SITE_BY_ID[settings.judge]?.label}
                    </button>
                  )
                ) : (
                  <span className="text-xs text-slate-500">Tip: choose “Final review by” above to let one AI check answer keys and write the final version.</span>
                )}
              </div>
              {judging?.error && <Alert tone="error">{judging.error}</Alert>}
            </div>
          )}

          {shown && <ItemContent item={{ ...result.item, data: shown }} />}
        </div>
      )}
    </div>
  );
}
