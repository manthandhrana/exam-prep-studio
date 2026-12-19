// MCQ mega bank: 100–500 topper-level MCQs from several AIs (e.g. ChatGPT + DeepSeek)
// in parallel batches over every topic, duplicates removed, every answer key solved
// blind by a different AI. Result: one item → timed test, drill, or question-paper PDF.
import { useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Rocket, Square, Timer, Printer, Play, ShieldCheck, CircleCheck, CircleX, Layers } from 'lucide-react';
import EngineBar from '@/components/ai/EngineBar.jsx';
import ResearchPanel from '@/components/ai/ResearchPanel.jsx';
import ScopePicker from '@/components/course/ScopePicker.jsx';
import { Alert, Field, Segmented, Spinner, Toggle } from '@/components/ui/index.jsx';
import { DIFFICULTY_PROFILES, FORMATS, SITE_BY_ID } from '@/lib/constants.js';
import { runTasks } from '@/lib/runner.js';
import {
  scopeTopics,
  planBatches,
  createBank,
  addToBank,
  stemsOf,
  batchRequest,
  parseBatch,
  verifyChunks,
  verifyRequest,
  parseVerify,
  applyVerify,
  finalQuestions,
} from '@/lib/bulk.js';
import { scopeTitle, allChapters } from '@/lib/syllabus.js';
import { addItem, updateItem, useStore } from '@/lib/store.js';
import { collectQuestions } from '@/lib/bank.js';
import { useSettings } from '@/lib/settings.js';

const TOTALS = [100, 200, 300, 500];

export default function MegaBankPage() {
  const { course } = useOutletContext();
  const navigate = useNavigate();
  const settings = useSettings();
  const sources = useStore((s) => s.items.filter((i) => i.courseId === course.id && i.type === 'source'));

  const [scope, setScope] = useState({ chapterIds: allChapters(course).map((c) => c.chapter.id), topicIds: [] });
  const [total, setTotal] = useState(100);
  const [profile, setProfile] = useState('tough');
  const [formats, setFormats] = useState([]);
  const [batchSize, setBatchSize] = useState(20);
  const [verify, setVerify] = useState(true);
  const [dropDisputed, setDropDisputed] = useState(true);
  const [extra, setExtra] = useState('');
  const [sourceIds, setSourceIds] = useState([]);

  const [run, setRun] = useState(null); // live progress
  const stopRef = useRef({ stopped: false });

  const topics = useMemo(() => scopeTopics(course, scope), [course, scope]);
  const batches = useMemo(() => (topics.length ? planBatches({ total, batchSize, topics }) : []), [topics, total, batchSize]);
  const sites = settings.sites || [];
  const minutesEst = Math.round((batches.length / Math.max(sites.length, 1)) * 2.5 + (verify ? (total / 25 / Math.max(sites.length, 1)) * 1.5 : 0));
  const sourceText = sources
    .filter((s) => sourceIds.includes(s.id))
    .map((s) => `# ${s.title}\n${s.data?.text || ''}`)
    .join('\n\n');

  const busy = run && !run.finished;

  async function start() {
    const stop = { stopped: false };
    stopRef.current = stop;
    const mix = DIFFICULTY_PROFILES.find((p) => p.id === profile).mix;
    const bank = createBank();
    const title = `MCQ mega bank: ${scopeTitle(course, scope)} · ${total} ${DIFFICULTY_PROFILES.find((p) => p.id === profile).label.toLowerCase()} MCQs`;
    let itemId = null;
    const state = {
      phase: 'generate',
      sites: Object.fromEntries(sites.map((s) => [s, { step: 'Waiting…', done: 0, failed: 0, down: false }])),
      batchesDone: 0,
      batchesTotal: batches.length,
      collected: 0,
      duplicates: 0,
      verified: 0,
      disputed: 0,
      checksDone: 0,
      checksTotal: 0,
      errors: [],
      itemId: null,
    };
    const push = () => setRun({ ...state, sites: { ...state.sites } });
    push();

    const save = (final) => {
      const { questions, disputed } = final ? finalQuestions(bank, total, { dropDisputed }) : { questions: bank.questions, disputed: [] };
      const fields = {
        courseId: course.id,
        type: 'mcq',
        mode: 'multi',
        difficulty: 'mixed',
        language: settings.language,
        scope,
        title,
        data: { title, questions, disputed },
        sites: [...new Set(bank.questions.map((q) => q.by))],
        report: { verified: state.verified, disputed: state.disputed, duplicates: bank.duplicates, profile, target: total },
      };
      if (!itemId) itemId = addItem(fields).id;
      else updateItem(itemId, fields);
      state.itemId = itemId;
    };

    const onEvent = (ev) => {
      const s = state.sites[ev.site];
      if (!s) return;
      if (ev.type === 'start') s.step = `${ev.task.label}: starting…`;
      if (ev.type === 'progress') s.step = `${ev.task.label}: ${ev.step}`;
      if (ev.type === 'done') {
        s.done++;
        s.step = `${ev.task.label}: done`;
      }
      if (ev.type === 'fail') {
        s.failed++;
        s.step = `${ev.task.label}: failed — ${ev.error}`;
        state.errors = [...state.errors.slice(-6), `${SITE_BY_ID[ev.site]?.label}: ${ev.error}`];
      }
      if (ev.type === 'site-down') {
        s.down = true;
        s.step = `Stopped using this site: ${ev.error}`;
      }
      push();
    };

    // 1. generate
    const genTasks = batches.map((b) => ({
      id: `b${b.index}`,
      label: `Batch ${b.index + 1}/${batches.length}`,
      build: () =>
        batchRequest({
          course,
          batch: b,
          batchSize,
          mix,
          formats,
          language: settings.language,
          extra,
          sources: sourceText,
          avoid: stemsOf(bank).slice(-60),
          totalBatches: batches.length,
          total,
        }),
      parse: parseBatch,
      batch: b,
    }));
    await runTasks({
      tasks: genTasks,
      sites,
      stop,
      name: `MCQ mega bank (${total})`,
      onEvent,
      onResult: (r) => {
        addToBank(bank, r.data, r.site, r.task.batch);
        state.batchesDone++;
        state.collected = bank.questions.length;
        state.duplicates = bank.duplicates;
        save(false);
        push();
      },
    });

    // 2. blind cross-check of every answer key
    if (verify && bank.questions.length && !stop.stopped) {
      state.phase = 'verify';
      const chunks = verifyChunks(bank, 25);
      state.checksTotal = chunks.length;
      push();
      await runTasks({
        tasks: chunks.map((c, i) => ({
          id: `v${i}`,
          label: `Check ${i + 1}/${chunks.length}`,
          exclude: c.author, // a different AI checks it (same AI in a new chat if only one is selected)
          build: () => verifyRequest(course, bank, c),
          parse: parseVerify,
          chunk: c,
        })),
        sites,
        stop,
        chatReuse: 2,
        name: 'MCQ mega bank · answer-key check',
        onEvent,
        onResult: (r) => {
          const { ok, bad } = applyVerify(bank, r.task.chunk, r.data, r.site);
          state.verified += ok;
          state.disputed += bad;
          state.checksDone++;
          push();
        },
      });
    }

    if (bank.questions.length) save(true);
    state.phase = 'done';
    state.finished = true;
    state.stopped = stop.stopped;
    push();
  }

  const item = useStore((s) => (run?.itemId ? s.items.find((i) => i.id === run.itemId) : null));
  const finalCount = item?.data?.questions?.length || 0;
  const minutes = Math.max(10, Math.round(finalCount * 0.8));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title flex items-center gap-2">
          <Layers className="text-navy-700" /> MCQ mega bank
        </h1>
        <p className="muted mt-1">
          100–500 topper-level MCQs from several AIs at once (e.g. ChatGPT + DeepSeek), spread over every topic, duplicates removed, and every answer key solved again by a
          different AI. Then take a timed test or download the question paper as PDF.
        </p>
      </div>

      <div className="card space-y-5 p-5">
        <div>
          <div className="label flex items-center justify-between">
            <span>1 · Chapters ({topics.length} topics)</span>
            <button className="text-xs text-navy-700 underline" onClick={() => setScope({ chapterIds: allChapters(course).map((c) => c.chapter.id), topicIds: [] })}>
              Whole course
            </button>
          </div>
          <ScopePicker course={course} mode="multi" scope={scope} onChange={setScope} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="2 · How many MCQs">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented value={TOTALS.includes(total) ? total : null} onChange={setTotal} options={TOTALS.map((n) => ({ id: n, label: String(n) }))} />
              <input type="number" min={20} max={1000} step={10} className="input w-24" value={total} onChange={(e) => setTotal(Math.max(10, Number(e.target.value) || 100))} />
            </div>
          </Field>
          <Field label="3 · How tough" hint={DIFFICULTY_PROFILES.find((p) => p.id === profile)?.hint}>
            <Segmented value={profile} onChange={setProfile} options={DIFFICULTY_PROFILES} />
          </Field>
          <Field label="Question formats (none = all kinds, mixed)">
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
          <Field label="Questions per AI reply" hint="20 is the sweet spot: long enough to be fast, short enough that the reply is never cut off.">
            <Segmented value={batchSize} onChange={setBatchSize} options={[15, 20, 25].map((n) => ({ id: n, label: String(n) }))} />
          </Field>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <Toggle
              checked={verify}
              onChange={setVerify}
              label={
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck size={13} /> Cross-check every answer key with another AI
                </span>
              }
              hint="ChatGPT's questions are solved blind by DeepSeek and the other way round. Disagreements are flagged."
            />
            <Toggle checked={dropDisputed} onChange={setDropDisputed} label="Leave out questions the checker disagrees with" hint="They stay visible on the item page for you to review." />
            <Field label="Extra instructions (optional)">
              <input className="input" placeholder="e.g. more numericals, Gujarat-specific examples, latest 2026 standards…" value={extra} onChange={(e) => setExtra(e.target.value)} />
            </Field>
          </div>
          <Field label="Ground the questions in your data lake (optional)" hint="Official notes, PYQ papers, web research.">
            {sources.length ? (
              <div className="flex flex-wrap gap-1.5">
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
            ) : (
              <p className="text-xs text-slate-500">No sources yet — run Google-dork research below or add them on the Data lake page.</p>
            )}
            <div className="mt-2">
              <ResearchPanel course={course} scope={scope} type="mcq" onSource={(id) => setSourceIds((ids) => [...ids, id])} />
            </div>
          </Field>
        </div>

        <div className="space-y-3 rounded-lg bg-slate-50 p-4">
          <div className="label mb-0">4 · Which AIs</div>
          <EngineBar showChat={false} />
          {settings.engine === 'manual' && <Alert tone="warn">The mega bank needs the automatic browser mode (Settings → Engine).</Alert>}
          {sites.length < 2 && <Alert tone="info">Tip: select ChatGPT + DeepSeek. Twice as fast, and each AI checks the other's answer keys.</Alert>}
          <div className="flex flex-wrap items-center gap-3">
            {busy ? (
              <button className="btn btn-danger" onClick={() => (stopRef.current.stopped = true)}>
                <Square size={14} /> Stop (keeps what is done)
              </button>
            ) : (
              <button className="btn btn-primary" disabled={!topics.length || !sites.length || settings.engine === 'manual'} onClick={start}>
                <Rocket size={16} /> Build {total} MCQs
              </button>
            )}
            <span className="text-xs text-slate-500">
              {batches.length} batches of {batchSize} over {topics.length} topics · about {minutesEst} min with {sites.length || 0} AI{sites.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>

      {run && (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-2">
            {busy ? <Spinner className="text-navy-700" /> : run.stopped ? <CircleX className="text-amber-600" size={18} /> : <CircleCheck className="text-emerald-600" size={18} />}
            <span className="font-semibold">
              {run.phase === 'generate' && `Writing questions — batch ${run.batchesDone}/${run.batchesTotal}`}
              {run.phase === 'verify' && `Cross-checking answer keys — ${run.checksDone}/${run.checksTotal}`}
              {run.phase === 'done' && (run.stopped ? 'Stopped — what was done is saved' : 'Done')}
            </span>
            <span className="chip">{run.collected} collected</span>
            {run.duplicates > 0 && <span className="chip">{run.duplicates} duplicates removed</span>}
            {run.verified > 0 && <span className="chip border-emerald-200 bg-emerald-50 text-emerald-800">✓ {run.verified} keys confirmed</span>}
            {run.disputed > 0 && <span className="chip border-amber-200 bg-amber-50 text-amber-800">{run.disputed} disputed</span>}
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-navy-700 transition-all"
              style={{
                width: `${
                  run.phase === 'generate' ? (run.batchesDone / Math.max(run.batchesTotal, 1)) * (verify ? 80 : 100) : run.phase === 'verify' ? 80 + (run.checksDone / Math.max(run.checksTotal, 1)) * 20 : 100
                }%`,
              }}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(run.sites).map(([site, s]) => (
              <div key={site} className={`rounded-lg border px-3 py-2 text-xs ${s.down ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center gap-2 font-semibold">
                  <span className="h-2 w-2 rounded-full" style={{ background: SITE_BY_ID[site]?.color }} />
                  {SITE_BY_ID[site]?.label}
                  <span className="ml-auto font-normal text-slate-500">
                    {s.done} done{s.failed ? ` · ${s.failed} retried` : ''}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-slate-600">{s.step}</div>
              </div>
            ))}
          </div>
          {run.errors.length > 0 && busy && <div className="text-xs text-slate-500">Last problem: {run.errors[run.errors.length - 1]} (the batch is retried automatically)</div>}

          {item && finalCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <span className="text-sm font-semibold">
                {run.finished ? `Final bank: ${finalCount} MCQs` : `${finalCount} so far (saved)`}
              </span>
              <div className="ml-auto flex flex-wrap gap-2">
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    navigate('../practice', { state: { qids: collectQuestions(course, [item]).map((q) => q.id), title: item.title, mode: 'exam', minutes, negative: 0.25 } })
                  }
                >
                  <Timer size={13} /> Start test ({minutes} min)
                </button>
                <button className="btn btn-sm" onClick={() => navigate('../practice', { state: { qids: collectQuestions(course, [item]).map((q) => q.id), title: item.title, mode: 'drill' } })}>
                  <Play size={13} /> Practise
                </button>
                <button className="btn btn-sm btn-gold" onClick={() => navigate(`../library/${item.id}?view=paper&print=1`)}>
                  <Printer size={13} /> Download PDF
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
