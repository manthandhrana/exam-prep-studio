import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Save, ChevronDown, ChevronRight } from 'lucide-react';
import SyllabusEditor from '@/components/course/SyllabusEditor.jsx';
import SyllabusUpdate from '@/components/course/SyllabusUpdate.jsx';
import { Field, Alert } from '@/components/ui/index.jsx';
import { updateCourse, useStore } from '@/lib/store.js';
import { coverageMap } from '@/lib/bank.js';
import { TYPES } from '@/lib/constants.js';

export default function SyllabusPage() {
  const { course } = useOutletContext();
  const navigate = useNavigate();
  const items = useStore((s) => s.items.filter((i) => i.courseId === course.id));
  const [units, setUnits] = useState(course.units);
  const [info, setInfo] = useState({ name: course.name, exam: course.exam || '', examDate: course.examDate || '', pattern: course.pattern || '' });
  const [showText, setShowText] = useState(false);
  const [saved, setSaved] = useState(false);
  const [fresh, setFresh] = useState(null); // ids added from an updated syllabus
  const dirty = JSON.stringify(units) !== JSON.stringify(course.units) || ['name', 'exam', 'examDate', 'pattern'].some((k) => (course[k] || '') !== info[k]);

  function save() {
    updateCourse(course.id, { ...info, units });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  // Updated syllabus merged in: save at once, keep the new text under the original one.
  function applyUpdate({ units: merged, fresh: ids, text, fileName, pattern }) {
    const note = text.trim() ? `----- Added on ${new Date().toLocaleDateString()}${fileName ? ` from ${fileName}` : ''} -----\n${text.trim()}` : '';
    const syllabusText = [course.syllabusText, note].filter(Boolean).join('\n\n').slice(0, 200000);
    const next = { ...info, pattern: info.pattern || pattern || '' };
    setUnits(merged);
    setInfo(next);
    setFresh(ids);
    updateCourse(course.id, { ...next, units: merged, syllabusText });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Syllabus</h1>
          <p className="muted mt-1">Click a topic to study it from scratch, or “Chapter” for chapter-wise material. Edit names, add or remove anything.</p>
        </div>
        <button className="btn btn-primary" disabled={!dirty} onClick={save}>
          <Save size={15} /> {saved ? 'Saved' : 'Save changes'}
        </button>
      </div>

      <div className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Course name">
          <input className="input" value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} />
        </Field>
        <Field label="Exam">
          <input className="input" value={info.exam} onChange={(e) => setInfo({ ...info, exam: e.target.value })} />
        </Field>
        <Field label="Exam date">
          <input type="date" className="input" value={info.examDate} onChange={(e) => setInfo({ ...info, examDate: e.target.value })} />
        </Field>
        <Field label="Exam pattern">
          <input className="input" placeholder="e.g. 200 MCQs, 0.25 negative" value={info.pattern} onChange={(e) => setInfo({ ...info, pattern: e.target.value })} />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span>Dots show what is already made:</span>
        {TYPES.filter((t) => !t.hidden).map((t) => (
          <span key={t.id} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: t.color }} /> {t.short}
          </span>
        ))}
      </div>
      <SyllabusUpdate course={course} units={units} onApply={applyUpdate} />

      {dirty && <Alert tone="warn">You have unsaved changes.</Alert>}

      <SyllabusEditor
        units={units}
        fresh={fresh}
        onChange={setUnits}
        coverage={coverageMap({ ...course, units }, items)}
        onStudy={(scope) =>
          navigate(`../studio?mode=${scope.topicIds.length ? 'scratch' : 'chapter'}&chapter=${scope.chapterIds[0]}${scope.topicIds.length ? `&topic=${scope.topicIds[0]}` : ''}`)
        }
      />

      {course.syllabusText && (
        <div className="card p-4">
          <button className="flex items-center gap-1 text-sm font-semibold text-slate-700" onClick={() => setShowText((v) => !v)}>
            {showText ? <ChevronDown size={15} /> : <ChevronRight size={15} />} Original syllabus text
          </button>
          {showText && <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-slate-50 p-3 text-xs whitespace-pre-wrap">{course.syllabusText}</pre>}
        </div>
      )}
    </div>
  );
}
