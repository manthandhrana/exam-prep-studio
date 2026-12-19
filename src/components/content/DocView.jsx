// Renders notes / quick sheets in the printed "quick revision notes" style:
// navy banner, numbered section bars, colour-cycled tables, TRICK and EXAM ALERT strips.
import { useState } from 'react';
import { Lightbulb, TriangleAlert, FlaskConical, Sparkles, XCircle, CheckCircle2, Eye } from 'lucide-react';
import RichText, { TeX } from '@/components/content/RichText.jsx';
import Icon from '@/components/ui/Icon.jsx';
import { TABLE_COLORS } from '@/lib/constants.js';

function Table({ block, color }) {
  return (
    <div className="overflow-x-auto rounded-md">
      {block.title && <div className="mb-1.5 text-[13px] font-bold text-navy-800">{block.title}</div>}
      <table className="qs-table">
        <thead>
          <tr style={{ background: color }}>
            {block.columns.map((c, i) => (
              <th key={i}>
                <RichText text={c} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((r, i) => (
            <tr key={i} style={{ background: i % 2 === 0 ? color + '14' : '#fff' }}>
              {r.map((cell, j) => (
                <td key={j} className={j === 0 ? 'font-medium text-slate-800' : ''}>
                  <RichText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Strip({ tone, label, icon: I, text }) {
  const tones = {
    trick: 'border-amber-500 bg-amber-50 text-amber-800',
    alert: 'border-red-600 bg-red-50 text-red-800',
    mistake: 'border-rose-400 bg-rose-50 text-rose-800',
  };
  return (
    <div className={`flex gap-2 rounded-r-md border-l-4 px-3 py-2 text-[13px] ${tones[tone]}`}>
      <I size={15} className="mt-0.5 shrink-0" />
      <div>
        <span className="font-bold">{label}: </span>
        <RichText text={text} className="font-semibold" />
      </div>
    </div>
  );
}

function Recall({ items }) {
  const [open, setOpen] = useState({});
  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wide text-indigo-700 uppercase">
        <Eye size={14} /> Quick recall — answer in your head, then reveal
      </div>
      <ol className="space-y-1.5">
        {items.map((it, i) => (
          <li key={i} className="text-[13px]">
            <button className="text-left text-slate-800 hover:text-indigo-700" onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}>
              <span className="font-semibold text-indigo-700">Q{i + 1}. </span>
              <RichText text={it.q} />
            </button>
            {open[i] && (
              <div className="mt-1 ml-6 rounded bg-white px-2 py-1 text-emerald-800 ring-1 ring-emerald-200">
                <RichText text={it.a} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Block({ block, tableColor }) {
  switch (block.type) {
    case 'table':
      return <Table block={block} color={tableColor} />;
    case 'trick':
      return <Strip tone="trick" label="TRICK" icon={Lightbulb} text={block.text} />;
    case 'alert':
      return <Strip tone="alert" label="EXAM ALERT" icon={TriangleAlert} text={block.text} />;
    case 'mistake':
      return <Strip tone="mistake" label="COMMON MISTAKE" icon={XCircle} text={block.text} />;
    case 'points':
      return (
        <ul className="space-y-1 text-[14px] leading-relaxed">
          {block.items.map((p, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-navy-600" />
              <RichText text={p} />
            </li>
          ))}
        </ul>
      );
    case 'steps':
      return (
        <div>
          {block.title && <div className="mb-1.5 text-[13px] font-bold text-navy-800">{block.title}</div>}
          <ol className="space-y-1.5">
            {block.items.map((s, i) => (
              <li key={i} className="flex gap-2.5 text-[14px]">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy-700 text-[11px] font-bold text-white">{i + 1}</span>
                <RichText text={s} />
              </li>
            ))}
          </ol>
        </div>
      );
    case 'example':
      return (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide text-emerald-700 uppercase">
            <FlaskConical size={14} /> {block.title || 'Example'}
          </div>
          <RichText text={block.text} as="div" className="text-[14px] leading-relaxed text-slate-800" />
        </div>
      );
    case 'analogy':
      return (
        <div className="rounded-lg border border-violet-200 bg-violet-50/60 px-3 py-2.5">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide text-violet-700 uppercase">
            <Sparkles size={14} /> Analogy
          </div>
          <RichText text={block.text} as="div" className="text-[14px] leading-relaxed text-slate-800" />
        </div>
      );
    case 'formula':
      return (
        <div className="rounded-lg border border-sky-200 bg-sky-50/60 px-3 py-2.5">
          {block.label && <div className="text-xs font-bold tracking-wide text-sky-800 uppercase">{block.label}</div>}
          <div className="overflow-x-auto py-1 text-center text-slate-900">
            <TeX tex={block.latex} display />
          </div>
          {block.note && <RichText text={block.note} as="div" className="text-[13px] text-slate-600" />}
        </div>
      );
    case 'diagram':
      return (
        <div>
          {block.title && <div className="mb-1.5 text-[13px] font-bold text-navy-800">{block.title}</div>}
          <pre className="overflow-x-auto rounded-lg bg-navy-950 p-3 font-mono text-[12px] leading-snug text-slate-100">{block.text}</pre>
        </div>
      );
    case 'keyterms':
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {block.items.map((k, i) => (
            <div key={i} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-[13px] font-bold text-navy-800">
                <RichText text={k.term} />
              </div>
              <RichText text={k.meaning} as="div" className="text-[13px] text-slate-600" />
            </div>
          ))}
        </div>
      );
    case 'recall':
      return <Recall items={block.items} />;
    default:
      return <RichText text={block.text} as="p" className="text-[14px] leading-relaxed text-slate-700" />;
  }
}

export default function DocView({ doc }) {
  let tableIndex = 0;
  return (
    <article className="mx-auto max-w-4xl space-y-5">
      <header className="rounded-xl bg-navy-900 px-6 py-7 text-center text-white shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          <RichText text={doc.title} />
        </h1>
        {doc.subtitle && <div className="mt-1.5 text-sm text-slate-300">{doc.subtitle}</div>}
        {doc.tags?.length > 0 && <div className="mt-3 text-sm text-slate-300">{doc.tags.join(' • ')}</div>}
      </header>

      {doc.intro && (
        <div className="card px-4 py-3 text-[14px] leading-relaxed">
          <RichText text={doc.intro} />
        </div>
      )}

      {doc.sections.map((s, si) => (
        <section key={si} className="qs-section space-y-2.5">
          <h2 className="flex items-center gap-2 rounded-lg bg-navy-900 px-4 py-2 text-[15px] font-bold text-white">
            <Icon name={s.icon} size={16} className="text-gold" />
            <span>
              {si + 1}. <RichText text={s.heading} />
            </span>
          </h2>
          <div className="space-y-2.5">
            {s.blocks.map((b, bi) => (
              <Block key={bi} block={b} tableColor={b.type === 'table' ? TABLE_COLORS[tableIndex++ % TABLE_COLORS.length] : undefined} />
            ))}
          </div>
        </section>
      ))}

      {doc.lastMinute?.length > 0 && (
        <section className="qs-section rounded-xl border-2 border-navy-700 bg-white p-4">
          <h2 className="mb-2 flex items-center gap-2 text-[15px] font-bold text-navy-800">
            <CheckCircle2 size={17} /> Last-minute facts
          </h2>
          <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {doc.lastMinute.map((f, i) => (
              <li key={i} className="flex gap-2 text-[13px]">
                <span className="font-bold text-navy-600">✓</span>
                <RichText text={f} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
