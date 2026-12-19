// Renders any saved item according to its content kind.
import { useState } from 'react';
import { Calculator, Lightbulb, Briefcase } from 'lucide-react';
import DocView from '@/components/content/DocView.jsx';
import FormulaSheet from '@/components/content/FormulaSheet.jsx';
import QuestionView from '@/components/content/QuestionView.jsx';
import RichText from '@/components/content/RichText.jsx';
import { DifficultyBadge } from '@/components/ui/index.jsx';
import { TYPE_BY_ID } from '@/lib/constants.js';

function Problem({ p, index }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="font-bold text-slate-700">Problem {index + 1}</span>
        <DifficultyBadge d={p.difficulty} />
        {p.concept && <span className="chip">{p.concept}</span>}
      </div>
      <RichText text={p.q} as="div" className="text-[15px] font-medium text-slate-800" />
      {p.given.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {p.given.map((g, i) => (
            <span key={i} className="rounded-md bg-sky-50 px-2 py-0.5 text-[13px] text-sky-900 ring-1 ring-sky-200">
              <RichText text={g} />
            </span>
          ))}
        </div>
      )}
      {open ? (
        <div className="space-y-2.5">
          <ol className="space-y-1.5">
            {p.steps.map((s, i) => (
              <li key={i} className="flex gap-2.5 text-[14px]">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-700 text-[11px] font-bold text-white">{i + 1}</span>
                <RichText text={s} />
              </li>
            ))}
          </ol>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[14px]">
            <b className="text-emerald-800">Answer: </b>
            <RichText text={p.answer} />
          </div>
          {p.shortcut && (
            <div className="flex gap-2 rounded-r-md border-l-4 border-amber-500 bg-amber-50 px-3 py-1.5 text-[13px] font-semibold text-amber-800">
              <Lightbulb size={14} className="mt-0.5 shrink-0" />
              <span>
                SHORTCUT: <RichText text={p.shortcut} />
              </span>
            </div>
          )}
        </div>
      ) : (
        <button className="btn btn-sm no-print" onClick={() => setOpen(true)}>
          <Calculator size={14} /> Show solution
        </button>
      )}
    </div>
  );
}

export default function ItemContent({ item }) {
  const kind = TYPE_BY_ID[item.type]?.kind;
  const d = item.data || {};
  if (kind === 'doc') return <DocView doc={d} />;
  if (kind === 'formulas') return <FormulaSheet data={{ formulas: [], questions: [], ...d }} />;
  if (kind === 'questions')
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        {d.questions.map((q, i) => (
          <QuestionView key={i} q={q} index={i} />
        ))}
      </div>
    );
  if (kind === 'problems')
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        {d.problems.map((p, i) => (
          <Problem key={i} p={p} index={i} />
        ))}
      </div>
    );
  if (kind === 'cases')
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {d.cases.map((c, ci) => (
          <div key={ci} className="space-y-3">
            <div className="rounded-xl bg-pink-900 px-4 py-3 text-white">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-pink-200 uppercase">
                <Briefcase size={14} /> Case study {ci + 1}
              </div>
              <div className="text-lg font-bold">{c.title}</div>
            </div>
            <div className="card px-4 py-3 text-[14px] leading-relaxed">
              <RichText text={c.scenario} />
            </div>
            {c.questions.map((q, i) => (
              <QuestionView key={i} q={q} index={i} />
            ))}
          </div>
        ))}
      </div>
    );
  if (kind === 'source') return <pre className="card mx-auto max-w-4xl overflow-auto p-4 text-xs whitespace-pre-wrap">{d.text}</pre>;
  return <pre className="card overflow-auto p-4 text-xs">{JSON.stringify(d, null, 2)}</pre>;
}
