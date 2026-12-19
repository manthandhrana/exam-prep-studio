// Create a course: name → syllabus (text or PDF) → AI structures it → edit → save.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileUp, Wand2, ListTree, ArrowRight } from 'lucide-react';
import EngineBar from '@/components/ai/EngineBar.jsx';
import AiAction from '@/components/ai/AiAction.jsx';
import SyllabusEditor from '@/components/course/SyllabusEditor.jsx';
import { Alert, Field, Segmented, Spinner } from '@/components/ui/index.jsx';
import { buildSyllabusPrompt } from '@/lib/prompts.js';
import { extractJSON } from '@/lib/json.js';
import { withIds, heuristicParse } from '@/lib/syllabus.js';
import { bestSyllabus } from '@/lib/merge.js';
import { extractPdfText, fileToBase64, looksReadable } from '@/lib/pdf.js';
import { addCourse } from '@/lib/store.js';
import { useSettings, setSettings } from '@/lib/settings.js';
import { LANGUAGES, SITE_BY_ID } from '@/lib/constants.js';

export default function NewCoursePage() {
  const navigate = useNavigate();
  const settings = useSettings();
  const [name, setName] = useState('');
  const [exam, setExam] = useState('');
  const [examDate, setExamDate] = useState('');
  const [source, setSource] = useState('text');
  const [text, setText] = useState('');
  const [pdf, setPdf] = useState(null); // { file, pages, readable }
  const [sendPdf, setSendPdf] = useState(false);
  const [pdfBusy, setPdfBusy] = useState('');
  const [units, setUnits] = useState(null);
  const [pattern, setPattern] = useState('');
  const [chatUrl, setChatUrl] = useState('');
  const [msg, setMsg] = useState('');
  const [picked, setPicked] = useState('');

  async function onPdf(file) {
    if (!file) return;
    setPdfBusy('Reading PDF…');
    setMsg('');
    try {
      const { text: t, pages } = await extractPdfText(file, (i, n) => setPdfBusy(`Reading page ${i}/${n}…`));
      const readable = looksReadable(t);
      setPdf({ file, pages, readable });
      setText(t);
      setSendPdf(!readable);
      if (!readable) setMsg('This PDF has little readable text (scanned, or a Gujarati/Hindi font). "Upload the PDF to the AI chat" is ticked so the AI reads the file itself.');
    } catch (e) {
      setMsg(`Could not read the PDF: ${e.message}`);
    } finally {
      setPdfBusy('');
    }
  }

  async function buildRequest() {
    if (!name.trim()) throw new Error('Enter the course name first.');
    const useFile = source === 'pdf' && pdf && sendPdf;
    if (!useFile && text.trim().length < 20) throw new Error('Paste the syllabus text (or upload a PDF) first.');
    const req = buildSyllabusPrompt({ name, exam, syllabusText: text, hasAttachment: useFile });
    if (useFile) {
      if (settings.engine === 'manual') throw new Error('In manual mode, attach the PDF in the AI chat yourself — or untick the upload option and use the extracted text.');
      if (pdf.file.size > 10_000_000) throw new Error('PDF is larger than 10 MB — paste the text instead or split the PDF.');
      req.attachment = { mime: 'application/pdf', base64: await fileToBase64(pdf.file), name: pdf.file.name };
    }
    return req;
  }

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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-slate-900">Syllabus</h2>
          <Segmented
            value={source}
            onChange={setSource}
            options={[
              { id: 'text', label: 'Paste text' },
              { id: 'pdf', label: 'Upload PDF' },
            ]}
          />
        </div>
        {source === 'pdf' && (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-slate-300 px-4 py-5 hover:border-navy-600 hover:bg-slate-50">
              <FileUp className="text-navy-700" />
              <div className="text-sm">
                <div className="font-medium">{pdf ? pdf.file.name : 'Choose the syllabus PDF'}</div>
                <div className="text-xs text-slate-500">{pdfBusy || (pdf ? `${pdf.pages} pages · text ${pdf.readable ? 'extracted' : 'not readable'}` : 'Text is extracted in your browser.')}</div>
              </div>
              {pdfBusy && <Spinner className="ml-auto" />}
              <input type="file" accept="application/pdf" className="hidden" onChange={(e) => onPdf(e.target.files?.[0])} />
            </label>
            {pdf && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={sendPdf} onChange={(e) => setSendPdf(e.target.checked)} />
                Upload the PDF to the AI chat (best for scanned or Gujarati/Hindi PDFs)
              </label>
            )}
          </div>
        )}
        <Field label={source === 'pdf' ? 'Extracted text (you can fix it)' : 'Syllabus text'}>
          <textarea
            className="input h-52 font-mono text-xs"
            placeholder={'Paste the official syllabus here, e.g.\n\nPart A: Electronics\n1. Semiconductor devices: diode, transistor, FET…\n2. Communication: AM, FM, sampling theorem…\n\nPart B: Computer Networks\n…'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        {msg && <Alert tone="warn">{msg}</Alert>}

        <div className="space-y-3 rounded-lg bg-slate-50 p-3">
          <EngineBar showLanguage={false} chatUrl={chatUrl} onChatUrl={setChatUrl} />
          <div className="flex flex-wrap items-start gap-2">
            <AiAction
              label="Build structure with AI"
              chatUrl={chatUrl}
              buildRequest={buildRequest}
              parse={(t) => {
                const { data } = extractJSON(t);
                const u = withIds(data.units || []);
                if (!u.length) throw new Error('The answer had no units.');
                return { units: u, pattern: data.pattern || '', exam: data.exam || '' };
              }}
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
