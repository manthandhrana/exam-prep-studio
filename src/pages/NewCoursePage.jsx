// Create a course: name → syllabus (text or PDF) → AI structures it → edit → save.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wand2, ListTree, ArrowRight } from 'lucide-react';
import EngineBar from '@/components/ai/EngineBar.jsx';
import AiAction from '@/components/ai/AiAction.jsx';
import SyllabusEditor from '@/components/course/SyllabusEditor.jsx';
import SyllabusSource, { useSyllabusSource, parseSyllabusAnswer } from '@/components/course/SyllabusSource.jsx';
import { Alert, Field, Segmented } from '@/components/ui/index.jsx';
import { withIds, heuristicParse } from '@/lib/syllabus.js';
import { bestSyllabus } from '@/lib/merge.js';
import { addCourse } from '@/lib/store.js';
import { useSettings, setSettings } from '@/lib/settings.js';
import { LANGUAGES, SITE_BY_ID } from '@/lib/constants.js';

export default function NewCoursePage() {
  const navigate = useNavigate();
  const settings = useSettings();
  const [name, setName] = useState('');
  const [exam, setExam] = useState('');
  const [examDate, setExamDate] = useState('');
  const src = useSyllabusSource();
  const { text, setMsg } = src;
  const [units, setUnits] = useState(null);
  const [pattern, setPattern] = useState('');
  const [chatUrl, setChatUrl] = useState('');
  const [picked, setPicked] = useState('');

  const buildRequest = () => src.buildRequest({ name, exam, engine: settings.engine });

  function save() {
    const course = addCourse({
      name: name.trim(),
      exam: exam.trim() || name.trim(),
      examDate,
      pattern,
      language: settings.language,
      syllabusText: text.slice(0, 100000),
      units,
    });
    navigate(`/c/${course.id}`);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="page-title">New course</h1>
        <p className="muted mt-1">Enter the exam, give the official syllabus, and let the AI turn it into units → chapters → topics.</p>
      </div>

      <div className="card grid gap-4 p-5 sm:grid-cols-2">
        <Field label="Course name">
          <input className="input" placeholder="e.g. Wireless PSI and Technical Operator" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Exam / recruiting body (optional)" hint="Helps the AI match the paper level and find PYQs.">
          <input className="input" placeholder="e.g. Gujarat Police Wireless PSI 2026" value={exam} onChange={(e) => setExam(e.target.value)} />
        </Field>
        <Field label="Exam date (optional)">
          <input type="date" className="input" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
        </Field>
        <Field label="Default study language">
          <Segmented value={settings.language} onChange={(language) => setSettings({ language })} options={LANGUAGES.map((l) => ({ id: l.id, label: l.label }))} />
        </Field>
      </div>

      <div className="card space-y-4 p-5">
        <SyllabusSource s={src} />

        <div className="space-y-3 rounded-lg bg-slate-50 p-3">
          <EngineBar showLanguage={false} chatUrl={chatUrl} onChatUrl={setChatUrl} />
          <div className="flex flex-wrap items-start gap-2">
            <AiAction
              label="Build structure with AI"
              chatUrl={chatUrl}
              buildRequest={buildRequest}
              parse={parseSyllabusAnswer}
              onDone={(results) => {
                const best = bestSyllabus(results);
                setUnits(best.data.units);
                setPattern(best.data.pattern);
                setPicked(results.length > 1 ? `Used ${SITE_BY_ID[best.site]?.label}'s structure (most complete of ${results.length} answers).` : '');
                if (!exam && best.data.exam) setExam(best.data.exam);
              }}
            />
            <button
              className="btn"
              onClick={() => {
                const u = heuristicParse(text);
                if (!u.length) setMsg('Could not detect any structure. Paste the syllabus text first.');
                else setUnits(u);
              }}
            >
              <Wand2 size={15} /> Auto-detect without AI
            </button>
            <button className="btn btn-ghost" onClick={() => setUnits(withIds([{ name: 'Unit 1', chapters: [{ name: 'Chapter 1', topics: [] }] }]))}>
              <ListTree size={15} /> Build by hand
            </button>
          </div>
        </div>
      </div>

      {units && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Study structure — edit anything</h2>
            {pattern && <span className="chip">{pattern}</span>}
          </div>
          {picked && <Alert tone="info">{picked}</Alert>}
          <SyllabusEditor units={units} onChange={setUnits} />
          <div className="flex justify-end">
            <button className="btn btn-primary" disabled={!name.trim() || !units.length} onClick={save}>
              Create course <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
