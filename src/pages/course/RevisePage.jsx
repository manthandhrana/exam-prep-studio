// Revise fast: every trick / exam alert / common mistake / last-minute fact from your notes
// in one feed, plus flashcards built from key terms, recall questions and MCQs.
import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Lightbulb, TriangleAlert, XCircle, CheckCircle2, Shuffle, ChevronLeft, ChevronRight, RotateCw } from 'lucide-react';
import { useStore } from '@/lib/store.js';
import { TYPE_BY_ID } from '@/lib/constants.js';
import { collectQuestions, shuffle } from '@/lib/bank.js';
import { scopeUnitIds } from '@/lib/syllabus.js';
import RichText from '@/components/content/RichText.jsx';
import { Empty, Segmented } from '@/components/ui/index.jsx';

const KIND_STYLE = {
  trick: { label: 'TRICK', icon: Lightbulb, cls: 'border-amber-500 bg-amber-50 text-amber-900' },
  alert: { label: 'EXAM ALERT', icon: TriangleAlert, cls: 'border-red-600 bg-red-50 text-red-900' },
  mistake: { label: 'MISTAKE', icon: XCircle, cls: 'border-rose-400 bg-rose-50 text-rose-900' },
  fact: { label: 'FACT', icon: CheckCircle2, cls: 'border-navy-600 bg-slate-50 text-slate-800' },
};

function Flashcards({ cards }) {
  const [order, setOrder] = useState(() => cards.map((_, i) => i));
  const [i, setI] = useState(0);
  const [flip, setFlip] = useState(false);
  if (!cards.length) return <Empty title="No flashcards yet">Generate deep notes (they include key terms and recall questions) or MCQs.</Empty>;
  const c = cards[order[i % order.length]];
  const go = (d) => {
    setFlip(false);
    setI((x) => (x + d + order.length) % order.length);
  };
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <button
        onClick={() => setFlip((f) => !f)}
        className={`flex min-h-64 w-full flex-col items-center justify-center rounded-2xl border-2 p-8 text-center shadow-sm transition ${
          flip ? 'border-emerald-300 bg-emerald-50' : 'border-navy-700 bg-white'
        }`}
      >
        <div className="mb-3 text-[11px] font-bold tracking-wide text-slate-400 uppercase">
          {flip ? 'Answer' : c.label} · {c.from}
        </div>
        <RichText text={flip ? c.back : c.front} as="div" className="text-lg leading-relaxed text-slate-900" />
        {!flip && <div className="mt-4 text-xs text-slate-400">click to flip</div>}
      </button>
      <div className="flex items-center justify-center gap-2">
        <button className="btn" onClick={() => go(-1)}>
          <ChevronLeft size={15} />
        </button>
        <span className="w-20 text-center text-sm text-slate-500">
          {(i % order.length) + 1} / {order.length}
        </span>
        <button className="btn" onClick={() => go(1)}>
          <ChevronRight size={15} />
        </button>
        <button
          className="btn"
          onClick={() => {
            setOrder(shuffle(order));
            setI(0);
            setFlip(false);
          }}
        >
          <Shuffle size={14} /> Shuffle
        </button>
        <button className="btn" onClick={() => setFlip((f) => !f)}>
          <RotateCw size={14} /> Flip
        </button>
      </div>
    </div>
  );
}

export default function RevisePage() {
  const { course } = useOutletContext();
  const items = useStore((s) => s.items.filter((i) => i.courseId === course.id));
  const [tab, setTab] = useState('feed');
  const [unit, setUnit] = useState('all');
  const [kinds, setKinds] = useState(['trick', 'alert', 'mistake', 'fact']);

  const filtered = useMemo(() => items.filter((it) => unit === 'all' || scopeUnitIds(course, it.scope).includes(unit)), [items, unit, course]);

  const feed = useMemo(() => {
    const out = [];
    for (const it of filtered) {
      if (TYPE_BY_ID[it.type]?.kind !== 'doc') continue;
      for (const s of it.data.sections || []) for (const b of s.blocks) if (['trick', 'alert', 'mistake'].includes(b.type)) out.push({ kind: b.type, text: b.text, item: it, section: s.heading });
      for (const f of it.data.lastMinute || []) out.push({ kind: 'fact', text: f, item: it, section: 'Last-minute facts' });
    }
    return out;
  }, [filtered]);

  const cards = useMemo(() => {
    const out = [];
    for (const it of filtered) {
      if (TYPE_BY_ID[it.type]?.kind !== 'doc') continue;
      for (const s of it.data.sections || [])
        for (const b of s.blocks) {
          if (b.type === 'keyterms') b.items.forEach((k) => out.push({ label: 'Key term', front: k.term, back: k.meaning, from: it.title }));
          if (b.type === 'recall') b.items.forEach((k) => out.push({ label: 'Recall', front: k.q, back: k.a, from: it.title }));
          if (b.type === 'formula') out.push({ label: 'Formula', front: b.label || 'Formula?', back: `$$${b.latex}$$${b.note ? '\n' + b.note : ''}`, from: it.title });
        }
    }
    for (const q of collectQuestions(course, filtered)) {
      out.push({ label: 'MCQ', front: q.q, back: `**${q.options[q.answer]}**\n${q.explanation}`, from: q.itemTitle });
    }
    return out;
  }, [filtered, course]);

  const shown = feed.filter((f) => kinds.includes(f.kind));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Revise fast</h1>
          <p className="muted mt-1">All tricks, exam alerts, common mistakes and last-minute facts from your notes — and flashcards.</p>
        </div>
        <div className="flex gap-2">
          <select className="input w-auto" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="all">All units</option>
            {course.units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <Segmented value={tab} onChange={setTab} options={[{ id: 'feed', label: `Tricks & alerts (${feed.length})` }, { id: 'cards', label: `Flashcards (${cards.length})` }]} />
        </div>
      </div>

      {tab === 'cards' ? (
        <Flashcards key={unit} cards={cards} />
      ) : !feed.length ? (
        <Empty title="Nothing to revise yet" action={<Link to="../studio?mode=revision&type=quicksheet" className="btn btn-primary">Make a quick sheet</Link>}>
          Quick sheets and notes contain tricks, exam alerts and last-minute facts — they will all show up here.
        </Empty>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {Object.entries(KIND_STYLE).map(([k, v]) => {
              const on = kinds.includes(k);
              return (
                <button key={k} className={`btn btn-sm ${on ? 'btn-primary' : ''}`} onClick={() => setKinds(on ? kinds.filter((x) => x !== k) : [...kinds, k])}>
                  <v.icon size={12} /> {v.label} ({feed.filter((f) => f.kind === k).length})
                </button>
              );
            })}
          </div>
          <div className="columns-1 gap-3 md:columns-2">
            {shown.map((f, i) => {
              const st = KIND_STYLE[f.kind];
              return (
                <div key={i} className={`mb-3 break-inside-avoid rounded-r-lg border-l-4 px-3 py-2 text-[14px] ${st.cls}`}>
                  <div className="mb-0.5 flex items-center gap-1 text-[10px] font-bold tracking-wide uppercase opacity-80">
                    <st.icon size={11} /> {st.label} ·{' '}
                    <Link to={`../library/${f.item.id}`} className="truncate hover:underline">
                      {f.section}
                    </Link>
                  </div>
                  <RichText text={f.text} />
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
