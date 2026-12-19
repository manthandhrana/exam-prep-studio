// Syllabus input shared by "New course" and "Syllabus → add from an updated syllabus":
// paste text, or upload a PDF (text is read in the browser; scanned / Gujarati / Hindi PDFs
// can be uploaded to the AI chat itself).
import { useState } from 'react';
import { FileUp } from 'lucide-react';
import { Alert, Field, Segmented, Spinner } from '@/components/ui/index.jsx';
import { buildSyllabusPrompt } from '@/lib/prompts.js';
import { extractPdfText, fileToBase64, looksReadable } from '@/lib/pdf.js';
import { extractJSON } from '@/lib/json.js';
import { withIds } from '@/lib/syllabus.js';

/** The AI's answer to buildSyllabusPrompt → { units, pattern, exam }. */
export function parseSyllabusAnswer(t) {
  const { data } = extractJSON(t);
  const units = withIds(data.units || []);
  if (!units.length) throw new Error('The answer had no units.');
  return { units, pattern: data.pattern || '', exam: data.exam || '' };
}

export function useSyllabusSource(initial = 'text') {
  const [source, setSource] = useState(initial);
  const [text, setText] = useState('');
  const [pdf, setPdf] = useState(null); // { file, pages, readable }
  const [sendPdf, setSendPdf] = useState(false);
  const [pdfBusy, setPdfBusy] = useState('');
  const [msg, setMsg] = useState('');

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

  function reset() {
    setText('');
    setPdf(null);
    setSendPdf(false);
    setMsg('');
  }

  /** The AI request for "structure this syllabus". existing = outline of the current course, when merging. */
  async function buildRequest({ name, exam, engine, existing }) {
    if (!name?.trim()) throw new Error('Enter the course name first.');
    const useFile = source === 'pdf' && pdf && sendPdf;
    if (!useFile && text.trim().length < 20) throw new Error('Paste the syllabus text (or upload a PDF) first.');
    const req = buildSyllabusPrompt({ name, exam, syllabusText: text, hasAttachment: useFile, existing });
    if (useFile) {
      if (engine === 'manual') throw new Error('In manual mode, attach the PDF in the AI chat yourself — or untick the upload option and use the extracted text.');
      if (pdf.file.size > 10_000_000) throw new Error('PDF is larger than 10 MB — paste the text instead or split the PDF.');
      req.attachment = { mime: 'application/pdf', base64: await fileToBase64(pdf.file), name: pdf.file.name };
    }
    return req;
  }

  return { source, setSource, text, setText, pdf, sendPdf, setSendPdf, pdfBusy, msg, setMsg, onPdf, reset, buildRequest };
}

export default function SyllabusSource({ s, title = 'Syllabus', pdfLabel = 'Choose the syllabus PDF' }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-900">{title}</h2>
        <Segmented
          value={s.source}
          onChange={s.setSource}
          options={[
            { id: 'text', label: 'Paste text' },
            { id: 'pdf', label: 'Upload PDF' },
          ]}
        />
      </div>
      {s.source === 'pdf' && (
        <div className="space-y-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-slate-300 px-4 py-5 hover:border-navy-600 hover:bg-slate-50">
            <FileUp className="text-navy-700" />
            <div className="text-sm">
              <div className="font-medium">{s.pdf ? s.pdf.file.name : pdfLabel}</div>
              <div className="text-xs text-slate-500">
                {s.pdfBusy || (s.pdf ? `${s.pdf.pages} pages · text ${s.pdf.readable ? 'extracted' : 'not readable'}` : 'Text is extracted in your browser.')}
              </div>
            </div>
            {s.pdfBusy && <Spinner className="ml-auto" />}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                s.onPdf(e.target.files?.[0]);
                e.target.value = ''; // the same file can be chosen again
              }}
            />
          </label>
          {s.pdf && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={s.sendPdf} onChange={(e) => s.setSendPdf(e.target.checked)} />
              Upload the PDF to the AI chat (best for scanned or Gujarati/Hindi PDFs)
            </label>
          )}
        </div>
      )}
      <Field label={s.source === 'pdf' ? 'Extracted text (you can fix it)' : 'Syllabus text'}>
        <textarea
          className="input h-52 font-mono text-xs"
          placeholder={'Paste the official syllabus here, e.g.\n\nPart A: Electronics\n1. Semiconductor devices: diode, transistor, FET…\n2. Communication: AM, FM, sampling theorem…\n\nPart B: Computer Networks\n…'}
          value={s.text}
          onChange={(e) => s.setText(e.target.value)}
        />
      </Field>
      {s.msg && <Alert tone="warn">{s.msg}</Alert>}
    </div>
  );
}
