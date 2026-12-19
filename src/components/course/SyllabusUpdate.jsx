// "Add from an updated syllabus": re-upload the syllabus PDF (or paste the new text) and only
// what is not in the course yet — units, chapters, topics — is added. Nothing is removed, and
// existing chapters keep their ids, so notes, MCQs and progress stay linked.
import { useState } from 'react';
import { FilePlus2, Wand2, CirclePlus, CircleCheck, X } from 'lucide-react';
import EngineBar from '@/components/ai/EngineBar.jsx';
import AiAction from '@/components/ai/AiAction.jsx';
import SyllabusSource, { useSyllabusSource, parseSyllabusAnswer } from '@/components/course/SyllabusSource.jsx';
import { Alert } from '@/components/ui/index.jsx';
import { mergeSyllabus, heuristicParse, outlineText } from '@/lib/syllabus.js';
import { bestSyllabus } from '@/lib/merge.js';
import { useSettings } from '@/lib/settings.js';
import { SITE_BY_ID } from '@/lib/constants.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function Preview({ p, onApply, onCancel }) {
  const total = p.added.units + p.added.chapters + p.added.topics;
  if (!total) {
    return (
      <Alert tone="ok">
        <span className="flex items-center gap-1.5">
          <CircleCheck size={14} /> Nothing new: every chapter and topic of this syllabus is already in your course.
        </span>
      </Alert>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
        New in this syllabus:
        {p.added.units > 0 && <span className="chip">+{plural(p.added.units, 'unit')}</span>}
        {p.added.chapters > 0 && <span className="chip">+{plural(p.added.chapters, 'chapter')}</span>}
        {p.added.topics > 0 && <span className="chip">+{plural(p.added.topics, 'topic')}</span>}
        {p.by && <span className="text-xs font-normal text-slate-500">({p.by})</span>}
      </div>
      <ul className="max-h-80 space-y-1.5 overflow-auto text-sm">
        {p.changes.map((c, i) => (
          <li key={i} className="rounded-md bg-white px-2.5 py-1.5">
            <div className="text-xs text-slate-500">
              {c.unit}
              {c.newUnit && <b className="ml-1 text-amber-700">(new unit)</b>}
            </div>
            <div className="font-medium text-slate-800">
              {c.newChapter ? <b className="mr-1 text-amber-700">New chapter:</b> : <span className="mr-1 text-slate-500">More topics in</span>}
              {c.chapter}
            </div>
            {c.topics.length > 0 && <div className="mt-0.5 text-xs text-slate-600">+ {c.topics.join(' · ')}</div>}
          </li>
        ))}
      </ul>
      {p.missing.length > 0 && (
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer">
            {p.missing.length} chapter{p.missing.length > 1 ? 's' : ''} of your course {p.missing.length > 1 ? 'are' : 'is'} not in this file — kept as they are.
          </summary>
          <div className="mt-1">{p.missing.join(' · ')}</div>
        </details>
      )}
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={onApply}>
          <CirclePlus size={15} /> Add to my syllabus
        </button>
        <button className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function SyllabusUpdate({ course, units, onApply }) {
  const settings = useSettings();
  const src = useSyllabusSource('pdf');
  const [open, setOpen] = useState(false);
  const [chatUrl, setChatUrl] = useState('');
  const [preview, setPreview] = useState(null);
  const [done, setDone] = useState('');

  function show(incoming, extra = {}) {
    setDone('');
    setPreview({ ...mergeSyllabus(units, incoming), ...extra });
  }

  function apply() {
    const p = preview;
    onApply({ units: p.units, fresh: p.fresh, text: src.text, fileName: src.pdf?.file?.name || '', pattern: p.pattern || '' });
    const parts = [p.added.units && plural(p.added.units, 'unit'), p.added.chapters && plural(p.added.chapters, 'chapter'), p.added.topics && plural(p.added.topics, 'topic')].filter(Boolean);
    setDone(`Added ${parts.join(', ')} and saved. New items are marked NEW below.`);
    setPreview(null);
    src.reset();
    setOpen(false);
  }

  if (!open) {
    return (
      <div className="space-y-2">
        <div className="card flex flex-wrap items-center gap-3 p-4">
          <FilePlus2 className="text-navy-700" size={20} />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-slate-900">Syllabus changed? Upload the PDF again</div>
            <div className="text-xs text-slate-500">Only chapters and topics that are not here yet are added. Nothing you already have is removed or renamed.</div>
          </div>
          <button className="btn" onClick={() => setOpen(true)}>
            <FilePlus2 size={14} /> Add from updated syllabus
          </button>
        </div>
        {done && <Alert tone="ok">{done}</Alert>}
      </div>
    );
  }

  return (
    <div className="card space-y-4 p-5">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <SyllabusSource s={src} title="Updated syllabus" pdfLabel="Choose the new / revised syllabus PDF" />
        </div>
        <button className="btn btn-ghost btn-sm" title="Close" onClick={() => (setOpen(false), setPreview(null))}>
          <X size={14} />
        </button>
      </div>
      <div className="space-y-3 rounded-lg bg-slate-50 p-3">
        <EngineBar showLanguage={false} chatUrl={chatUrl} onChatUrl={setChatUrl} />
        <div className="flex flex-wrap items-start gap-2">
          <AiAction
            label="Find what is new (AI)"
            chatUrl={chatUrl}
            buildRequest={() => src.buildRequest({ name: course.name, exam: course.exam, engine: settings.engine, existing: outlineText(units) })}
            parse={parseSyllabusAnswer}
            onDone={(results) => {
              const best = bestSyllabus(results);
              show(best.data.units, {
                pattern: best.data.pattern,
                by: results.length > 1 ? `from ${SITE_BY_ID[best.site]?.label}'s answer, the most complete of ${results.length}` : '',
              });
            }}
          />
          <button
            className="btn"
            onClick={() => {
              const u = heuristicParse(src.text);
              if (!u.length) src.setMsg('Could not detect any structure. Upload the PDF or paste the syllabus text first.');
              else show(u, { by: 'auto-detected without AI' });
            }}
          >
            <Wand2 size={15} /> Auto-detect without AI
          </button>
        </div>
      </div>
      {preview && <Preview p={preview} onApply={apply} onCancel={() => setPreview(null)} />}
    </div>
  );
}
