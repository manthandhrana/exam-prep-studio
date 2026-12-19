// Printable question paper: header, all questions, an answer-key grid, then the full
// solutions. Used for "Download PDF" (browser print → Save as PDF).
import RichText from '@/components/content/RichText.jsx';
import { QuestionStem } from '@/components/content/QuestionView.jsx';
import { DIFF_BY_ID, SITE_BY_ID } from '@/lib/constants.js';

const L = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function PaperView({ title, course, questions, showKey = true, showSolutions = true, minutes, negative }) {
  const counts = questions.reduce((m, q) => ((m[q.difficulty] = (m[q.difficulty] || 0) + 1), m), {});
  return (
    <div className="paper mx-auto max-w-4xl space-y-5 text-slate-900">
      <div className="rounded-xl bg-navy-900 px-6 py-5 text-white print:rounded-none">
        <div className="text-xs font-semibold tracking-widest text-gold uppercase">{course?.exam || course?.name}</div>
        <h1 className="mt-1 text-2xl font-extrabold">{title}</h1>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-200">
          <span>Questions: {questions.length}</span>
          {minutes ? <span>Time: {minutes} min</span> : null}
          <span>Marks: {questions.length}</span>
          {negative ? <span>Negative: −{negative} per wrong answer</span> : null}
          <span>
            {Object.entries(counts)
              .map(([d, n]) => `${DIFF_BY_ID[d]?.label || d} ${n}`)
              .join(' · ')}
          </span>
        </div>
      </div>

      <ol className="space-y-4">
        {questions.map((q, i) => (
          <li key={i} className="qs-section break-inside-avoid rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="mb-1.5 flex items-center gap-2 text-xs text-slate-500">
              <span className="rounded bg-navy-900 px-1.5 py-0.5 font-bold text-white">Q{i + 1}</span>
              {q.topic && <span>{q.topic}</span>}
              <span className="ml-auto">{DIFF_BY_ID[q.difficulty]?.label}</span>
            </div>
            <QuestionStem q={q} />
            <div className={`mt-2 grid gap-x-6 gap-y-1 text-[14px] ${q.options.every((o) => o.length < 38) ? 'sm:grid-cols-2' : ''}`}>
              {q.options.map((o, j) => (
                <div key={j} className="flex gap-2">
                  <span className="font-bold">({L[j]})</span>
                  <RichText text={o} />
                </div>
              ))}
            </div>
          </li>
        ))}
      </ol>

      {showKey && (
        <section className="qs-section break-before-page">
          <h2 className="mb-2 rounded-md bg-navy-900 px-3 py-1.5 text-sm font-bold tracking-wide text-white uppercase">Answer key</h2>
          <div className="grid grid-cols-5 gap-1 text-sm sm:grid-cols-10">
            {questions.map((q, i) => (
              <div key={i} className="rounded border border-slate-200 px-1.5 py-1 text-center">
                <span className="text-slate-500">{i + 1}.</span> <b>{L[q.answer]}</b>
              </div>
            ))}
          </div>
        </section>
      )}

      {showSolutions && (
        <section className="space-y-3">
          <h2 className="rounded-md bg-emerald-800 px-3 py-1.5 text-sm font-bold tracking-wide text-white uppercase">Solutions & explanations</h2>
          {questions.map((q, i) => (
            <div key={i} className="break-inside-avoid border-l-4 border-emerald-600 bg-emerald-50/60 px-3 py-2 text-[13.5px]">
              <div className="font-bold text-emerald-900">
                Q{i + 1} → ({L[q.answer]}) <RichText text={q.options[q.answer]} />
                {q.verifiedBy && <span className="ml-2 text-xs font-normal text-emerald-700">✓ checked by {SITE_BY_ID[q.verifiedBy]?.label || q.verifiedBy}</span>}
              </div>
              <RichText text={q.explanation} as="div" className="mt-0.5 text-slate-800" />
              {q.trap && (
                <div className="mt-1 text-amber-900">
                  <b>Trap: </b>
                  <RichText text={q.trap} />
                </div>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
