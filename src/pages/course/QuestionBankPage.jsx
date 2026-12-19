import { useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { Search, Play, WandSparkles } from 'lucide-react';
import { useStore } from '@/lib/store.js';
import { collectQuestions, answerHistory } from '@/lib/bank.js';
import { FORMATS, DIFFICULTIES, SITE_BY_ID } from '@/lib/constants.js';
import QuestionView from '@/components/content/QuestionView.jsx';
import { Empty, Segmented } from '@/components/ui/index.jsx';

const PAGE = 30;

export default function QuestionBankPage() {
  const { course } = useOutletContext();
  const navigate = useNavigate();
  const items = useStore((s) => s.items);
  const attempts = useStore((s) => s.attempts);
  const bank = useMemo(() => collectQuestions(course, items), [course, items]);
  const history = useMemo(() => answerHistory(attempts, course.id), [attempts, course.id]);

  const [unit, setUnit] = useState('all');
  const [source, setSource] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [format, setFormat] = useState('all');
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return bank.filter((x) => {
      const h = history.get(x.id);
      return (
        (unit === 'all' || x.unitIds.includes(unit)) &&
        (source === 'all' || x.type === source) &&
        (difficulty === 'all' || x.difficulty === difficulty) &&
        (format === 'all' || x.format === format) &&
        (status === 'all' || (status === 'new' && !h) || (status === 'wrong' && h && !h.correct) || (status === 'right' && h?.correct)) &&
        (!needle || (x.q + ' ' + x.options.join(' ') + ' ' + (x.topic || '')).toLowerCase().includes(needle))
      );
    });
  }, [bank, history, unit, source, difficulty, format, status, q]);

  if (!bank.length) {
    return (
      <Empty title="Your question bank is empty" action={<Link to="../studio?type=mcq&mode=chapter" className="btn btn-primary"><WandSparkles size={14} /> Generate MCQs</Link>}>
        MCQs, PYQs, hard questions and case-study questions you generate are collected here automatically.
      </Empty>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Question bank</h1>
          <p className="muted mt-1">
            {bank.length} questions from {new Set(bank.map((x) => x.itemId)).size} sets. Filter, browse, or practise any selection.
          </p>
        </div>
        <button
          className="btn btn-primary"
          disabled={!list.length}
          onClick={() => navigate('../practice', { state: { qids: list.slice(0, 100).map((x) => x.id), title: 'Question bank practice', mode: 'drill' } })}
        >
          <Play size={14} /> Practise these ({Math.min(list.length, 100)})
        </button>
      </div>

      <div className="card space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm">
            <Search size={14} className="text-slate-400" />
            <input className="w-full outline-none" placeholder="Search questions…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <select className="input w-auto" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="all">All units</option>
            {course.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <select className="input w-auto" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="all">All formats</option>
            {FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2">
          <Segmented size="sm" value={source} onChange={setSource} options={[{ id: 'all', label: 'All' }, { id: 'mcq', label: 'MCQs' }, { id: 'pyq', label: 'PYQs' }, { id: 'hard', label: 'Hard' }, { id: 'cases', label: 'Cases' }]} />
          <Segmented size="sm" value={difficulty} onChange={setDifficulty} options={[{ id: 'all', label: 'Any level' }, ...DIFFICULTIES]} />
          <Segmented size="sm" value={status} onChange={setStatus} options={[{ id: 'all', label: 'All' }, { id: 'new', label: 'Not attempted' }, { id: 'wrong', label: 'Got wrong' }, { id: 'right', label: 'Got right' }]} />
        </div>
      </div>

      <div className="text-sm text-slate-500">{list.length} questions</div>
      <div className="space-y-3">
        {list.slice(0, limit).map((x, i) => (
          <div key={x.id} className="space-y-1">
            <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-400">
              <Link to={`../library/${x.itemId}`} className="hover:text-navy-700 hover:underline">
                {x.itemTitle}
              </Link>
              {x.by && <span>· by {SITE_BY_ID[x.by]?.label || x.by}</span>}
              {x.alsoBy?.length > 0 && <span>· also by {x.alsoBy.map((s) => SITE_BY_ID[s]?.label || s).join(', ')}</span>}
              {x.conflict && <span className="font-semibold text-amber-700">· AIs disagreed on the answer ({x.conflictNote}) — verify</span>}
            </div>
            <QuestionView q={x} index={i} />
          </div>
        ))}
      </div>
      {list.length > limit && (
        <button className="btn w-full" onClick={() => setLimit((l) => l + PAGE)}>
          Show more ({list.length - limit} left)
        </button>
      )}
    </div>
  );
}
