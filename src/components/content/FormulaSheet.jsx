// Formula sheet: one card per formula (big formula, symbol table with units, when to
// use, derivation, rearranged forms, worked example, trap), then the formula-based MCQs.
import { Sigma, TriangleAlert, Calculator, ListOrdered } from 'lucide-react';
import RichText, { TeX } from '@/components/content/RichText.jsx';
import QuestionView from '@/components/content/QuestionView.jsx';

function FormulaCard({ f, index }) {
  return (
    <div className="qs-section break-inside-avoid overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 bg-indigo-700 px-4 py-2 text-white">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-xs font-bold">{index + 1}</span>
        <span className="font-semibold">{f.name}</span>
        {f.topic && <span className="ml-auto text-xs text-indigo-200">{f.topic}</span>}
      </div>
      <div className="space-y-3 p-4">
        <div className="overflow-x-auto rounded-lg bg-indigo-50 px-4 py-3 text-center text-lg">
          <TeX tex={f.latex} display />
        </div>

        {f.symbols.length > 0 && (
          <table className="w-full text-[13.5px]">
            <thead>
              <tr className="bg-slate-100 text-left text-xs text-slate-600 uppercase">
                <th className="px-2 py-1">Symbol</th>
                <th className="px-2 py-1">Meaning</th>
                <th className="px-2 py-1">SI unit</th>
              </tr>
            </thead>
            <tbody>
              {f.symbols.map((s, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="px-2 py-1">
                    <TeX tex={s.symbol} />
                  </td>
                  <td className="px-2 py-1">
                    <RichText text={s.meaning} />
                  </td>
                  <td className="px-2 py-1 text-slate-600">
                    <RichText text={s.unit} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {f.when && (
          <div className="text-[14px]">
            <b className="text-indigo-800">When to use: </b>
            <RichText text={f.when} />
          </div>
        )}

        {f.forms.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[14px]">
            <b className="text-indigo-800">Other forms:</b>
            {f.forms.map((x, i) => (
              <span key={i} className="rounded-md bg-slate-50 px-2 py-0.5 ring-1 ring-slate-200">
                <TeX tex={x} />
              </span>
            ))}
          </div>
        )}

        {f.derivation.length > 0 && (
          <div className="rounded-lg border border-slate-200 px-3 py-2">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-600 uppercase">
              <ListOrdered size={13} /> Derivation
            </div>
            <ol className="list-decimal space-y-0.5 pl-5 text-[13.5px]">
              {f.derivation.map((d, i) => (
                <li key={i}>
                  <RichText text={d} />
                </li>
              ))}
            </ol>
          </div>
        )}

        {f.example?.q && (
          <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-[13.5px]">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-sky-800 uppercase">
              <Calculator size={13} /> Worked example
            </div>
            <RichText text={f.example.q} as="div" className="font-medium" />
            <ol className="mt-1 list-decimal space-y-0.5 pl-5">
              {f.example.steps.map((s, i) => (
                <li key={i}>
                  <RichText text={s} />
                </li>
              ))}
            </ol>
            {f.example.answer && (
              <div className="mt-1 font-semibold text-emerald-800">
                Answer: <RichText text={f.example.answer} />
              </div>
            )}
          </div>
        )}

        {f.trap && (
          <div className="flex gap-2 rounded-r-md border-l-4 border-amber-500 bg-amber-50 px-3 py-1.5 text-[13px] text-amber-900">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
            <span>
              <b>Trap: </b>
              <RichText text={f.trap} />
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function FormulaSheet({ data }) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {data.formulas.length > 0 && (
        <>
          <div className="flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-3 text-white">
            <Sigma size={20} className="text-gold" />
            <div>
              <div className="text-lg font-bold">{data.title || 'Formula sheet'}</div>
              <div className="text-xs text-slate-300">
                {data.formulas.length} formulas · {data.questions.length} formula-based questions
              </div>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {data.formulas.map((f, i) => (
              <FormulaCard key={i} f={f} index={i} />
            ))}
          </div>
        </>
      )}
      {data.questions.length > 0 && (
        <div className="mx-auto max-w-3xl space-y-3">
          <h2 className="rounded-md bg-indigo-700 px-3 py-1.5 text-sm font-bold tracking-wide text-white uppercase">Formula-based questions</h2>
          {data.questions.map((q, i) => (
            <QuestionView key={i} q={q} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
