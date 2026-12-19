// One MCQ: stem + structured parts (statements, assertion/reason, match lists) + options.
// Used for browsing (reveal answer) and inside the practice runner (controlled).
import { useState } from 'react';
import { Check, X, Lightbulb, TriangleAlert } from 'lucide-react';
import RichText from '@/components/content/RichText.jsx';
import { DifficultyBadge } from '@/components/ui/index.jsx';
import { FORMAT_BY_ID } from '@/lib/constants.js';

const L = ['A', 'B', 'C', 'D', 'E', 'F'];

export function QuestionStem({ q }) {
  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed text-slate-800">
      {q.scenario && (
        <div className="rounded-lg border border-pink-200 bg-pink-50/60 px-3 py-2 text-[13px]">
          <div className="mb-0.5 text-xs font-bold text-pink-800 uppercase">Case: {q.caseTitle}</div>
          <RichText text={q.scenario} />
        </div>
      )}
      <RichText text={q.q} as="div" className="font-medium" />
      {q.statements?.length > 0 && (
        <ol className="space-y-1 rounded-lg bg-slate-50 px-3 py-2 text-[14px]">
          {q.statements.map((s, i) => (
            <li key={i}>
              <RichText text={/^(statement|\d|[ivx]+[.)])/i.test(s) ? s : `${i + 1}. ${s}`} />
            </li>
          ))}
        </ol>
      )}
      {q.assertion && (
        <div className="space-y-1 rounded-lg bg-slate-50 px-3 py-2 text-[14px]">
          <div>
            <span className="font-bold">Assertion (A): </span>
            <RichText text={q.assertion} />
          </div>
          <div>
            <span className="font-bold">Reason (R): </span>
            <RichText text={q.reason} />
          </div>
        </div>
      )}
      {q.listI?.length > 0 && (
        <table className="w-full max-w-xl overflow-hidden rounded-lg text-[14px] ring-1 ring-slate-200">
          <thead className="bg-slate-100 text-left text-xs text-slate-600 uppercase">
            <tr>
              <th className="px-3 py-1.5">List-I</th>
              <th className="px-3 py-1.5">List-II</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(q.listI.length, q.listII?.length || 0) }).map((_, i) => (
              <tr key={i} className="border-t border-slate-200">
                <td className="px-3 py-1.5">
                  <RichText text={q.listI[i] || ''} />
                </td>
                <td className="px-3 py-1.5">
                  <RichText text={q.listII?.[i] || ''} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Options({ q, chosen, reveal, onChoose }) {
  return (
    <div className="grid gap-2">
      {q.options.map((o, i) => {
        const isAns = i === q.answer;
        const isChosen = i === chosen;
        let cls = 'border-slate-200 bg-white hover:border-navy-600/50 hover:bg-slate-50';
        if (reveal && isAns) cls = 'border-emerald-500 bg-emerald-50';
        else if (reveal && isChosen) cls = 'border-red-400 bg-red-50';
        else if (isChosen) cls = 'border-navy-600 bg-navy-600/5 ring-1 ring-navy-600';
        return (
          <button
            key={i}
            type="button"
            disabled={!onChoose}
            onClick={() => onChoose?.(i)}
            className={`flex items-start gap-3 rounded-lg border px-3 py-2 text-left text-[14px] transition disabled:cursor-default ${cls}`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                reveal && isAns ? 'bg-emerald-600 text-white' : reveal && isChosen ? 'bg-red-500 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {reveal && isAns ? <Check size={14} /> : reveal && isChosen ? <X size={14} /> : L[i]}
            </span>
            <RichText text={o} className="pt-0.5" />
          </button>
        );
      })}
    </div>
  );
}

export function Explanation({ q }) {
  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[14px] text-slate-800">
        <span className="font-bold text-emerald-800">Answer: {L[q.answer]}. </span>
        <RichText text={q.explanation} />
      </div>
      {q.trap && (
        <div className="flex gap-2 rounded-r-md border-l-4 border-amber-500 bg-amber-50 px-3 py-1.5 text-[13px] text-amber-900">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <span>
            <b>Trap: </b>
            <RichText text={q.trap} />
          </span>
        </div>
      )}
    </div>
  );
}

export function QuestionMeta({ q, index }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
      {index !== undefined && <span className="font-bold text-slate-700">Q{index + 1}</span>}
      <DifficultyBadge d={q.difficulty} />
      <span className="chip">{FORMAT_BY_ID[q.format]?.label || q.format}</span>
      {q.topic && <span className="chip">{q.topic}</span>}
      {q.source && (
        <span className={`chip ${/not verified|pattern/i.test(q.source) ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-violet-200 bg-violet-50 text-violet-800'}`}>
          {q.source}
        </span>
      )}
    </div>
  );
}

/** Browse mode: pick an option or click "Show answer". */
export default function QuestionView({ q, index }) {
  const [chosen, setChosen] = useState(null);
  const [reveal, setReveal] = useState(false);
  return (
    <div className="card space-y-3 p-4">
      <QuestionMeta q={q} index={index} />
      <QuestionStem q={q} />
      <Options
        q={q}
        chosen={chosen}
        reveal={reveal}
        onChoose={(i) => {
          setChosen(i);
          setReveal(true);
        }}
      />
      {reveal ? (
        <Explanation q={q} />
      ) : (
        <button className="btn btn-sm no-print" onClick={() => setReveal(true)}>
          <Lightbulb size={14} /> Show answer
        </button>
      )}
    </div>
  );
}
