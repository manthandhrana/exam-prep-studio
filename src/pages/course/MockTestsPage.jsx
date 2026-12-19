import { useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { ChevronDown, ChevronRight, Play, WandSparkles } from 'lucide-react';
import { useStore } from '@/lib/store.js';
import { collectQuestions, shuffle } from '@/lib/bank.js';
import { FORMATS, DIFFICULTIES } from '@/lib/constants.js';
import { Field, Segmented } from '@/components/ui/index.jsx';

export default function MockTestsPage() {
  const { course } = useOutletContext();
  const navigate = useNavigate();
  const items = useStore((s) => s.items);
  const attempts = useStore((s) => s.attempts.filter((a) => a.courseId === course.id));
  const bank = useMemo(() => collectQuestions(course, items), [course, items]);

  const [open, setOpen] = useState(true);
  const [units, setUnits] = useState([]);
  const [format, setFormat] = useState('any');
  const [difficulty, setDifficulty] = useState('any');
  const [source, setSource] = useState('any');
  const [count, setCount] = useState(20);
  const [mode, setMode] = useState('exam');
  const [negative, setNegative] = useState(0);

  const pool = bank.filter(
    (q) =>
      (!units.length || q.unitIds.some((u) => units.includes(u))) &&
      (format === 'any' || q.format === format) &&
      (difficulty === 'any' || q.difficulty === difficulty) &&
      (source === 'any' || q.type === source)
  );

  function start(qs, title, opts = {}) {
    navigate('../practice', {
      state: { qids: qs.map((q) => q.id), title, mode: opts.mode || 'exam', minutes: opts.minutes ?? Math.ceil(qs.length * 1.2), negative: opts.negative ?? negative },
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Mock tests</h1>
        <p className="muted mt-1">Unit tests, quick drills and your results. Questions come from everything you generated (MCQs, PYQs, hard questions, case studies).</p>
      </div>

      {!bank.length && (
        <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
          No questions yet.
          <Link to="../studio?type=mcq&mode=chapter" className="btn btn-primary btn-sm">
            <WandSparkles size={13} /> Generate MCQs
          </Link>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {course.units.map((u, i) => {
          const qs = bank.filter((q) => q.unitIds.includes(u.id));
          const last = attempts.find((a) => a.title === `Unit test ${i + 1} · ${u.name}`);
          return (
            <div key={u.id} className="card flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-800">
                  Unit test {i + 1} · {u.name}
                </div>
                <div className="text-xs text-slate-500">
                  {Math.min(qs.length, 25)} questions · {Math.ceil(Math.min(qs.length, 25) * 1.2)} min
                  {last && ` · last ${new Date(last.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}
                </div>
              </div>
              {last && (
                <span className="text-sm font-bold text-slate-800">
                  {last.score}
                  <span className="text-xs text-slate-400">/{last.total}</span>
                </span>
              )}
              <button className={`btn btn-sm ${last ? '' : 'btn-primary'}`} disabled={!qs.length} onClick={() => start(shuffle(qs).slice(0, 25), `Unit test ${i + 1} · ${u.name}`)}>
                {last ? 'Retake' : 'Start'}
              </button>
            </div>
          );
        })}
      </div>

      <div className="card p-5">
        <button className="flex items-center gap-1.5 font-semibold text-slate-900" onClick={() => setOpen((o) => !o)}>
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />} Build a quick drill
        </button>
        {open && (
          <div className="mt-4 space-y-4">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Field label="Units">
                <select multiple className="input h-28" value={units} onChange={(e) => setUnits([...e.target.selectedOptions].map((o) => o.value))}>
                  {course.units.map((u, i) => (
                    <option key={u.id} value={u.id}>
                      {i + 1} · {u.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Format">
                <select className="input" value={format} onChange={(e) => setFormat(e.target.value)}>
                  <option value="any">Any</option>
                  {FORMATS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Source / difficulty">
                <div className="space-y-2">
                  <select className="input" value={source} onChange={(e) => setSource(e.target.value)}>
                    <option value="any">All sources</option>
                    <option value="mcq">MCQs</option>
                    <option value="pyq">PYQs</option>
                    <option value="hard">Hard / tricky</option>
                    <option value="cases">Case studies</option>
                  </select>
                  <select className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                    <option value="any">Any difficulty</option>
                    {DIFFICULTIES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </Field>
              <Field label="Questions">
                <input type="number" min={1} className="input" value={count} onChange={(e) => setCount(Number(e.target.value))} />
                <p className="mt-1 text-xs text-slate-500">{pool.length} match these filters</p>
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Segmented
                size="sm"
                value={mode}
                onChange={setMode}
                options={[
                  { id: 'exam', label: 'Exam mode (timed, answers at end)' },
                  { id: 'drill', label: 'Drill (instant answers)' },
                ]}
              />
              <label className="flex items-center gap-2 text-sm text-slate-600">
                Negative marking
                <select className="input w-auto py-1" value={negative} onChange={(e) => setNegative(Number(e.target.value))}>
                  <option value={0}>none</option>
                  <option value={0.25}>−0.25</option>
                  <option value={0.33}>−1/3</option>
                  <option value={0.5}>−0.5</option>
                </select>
              </label>
              <button
                className="btn btn-primary ml-auto"
                disabled={!pool.length}
                onClick={() => start(shuffle(pool).slice(0, count), 'Quick drill', { mode, minutes: mode === 'drill' ? 0 : undefined })}
              >
                <Play size={14} /> Start drill
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <h2 className="font-semibold text-slate-900">Your results</h2>
        {!attempts.length && <p className="muted">No attempts yet.</p>}
        {attempts.map((a) => {
          const right = a.answers.filter((x) => x.correct).length;
          const wrong = a.answers.length - right;
          return (
            <div key={a.id} className="card flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-800">{a.title}</div>
                <div className="text-xs text-slate-500">
                  {new Date(a.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {right} right, {wrong} wrong,{' '}
                  {a.total - a.answers.length} left
                </div>
              </div>
              <span className="text-lg font-bold text-slate-900">
                {a.score}
                <span className="text-xs text-slate-400">/{a.total}</span>
              </span>
              <button className="btn btn-sm" onClick={() => navigate('../practice', { state: { reviewAttemptId: a.id } })}>
                Review
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
