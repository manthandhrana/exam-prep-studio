// Data lake: what is stored, where (local disk / Cloudinary per .env), sync, import/export,
// and raw source material (official notes, PYQ papers, web pages) used to ground the AI.
import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Download, Upload, CloudUpload, CloudDownload, FileUp, Plus, Trash2, Terminal, HardDrive, Cloud } from 'lucide-react';
import { useStore, exportData, mergeData, pushAll, pullAll, addItem, deleteItem, serverStorageOn, refreshServer, uid, syncWithServer } from '@/lib/store.js';
import { TYPES } from '@/lib/constants.js';
import { normalizeQuestions } from '@/lib/json.js';
import { extractPdfText } from '@/lib/pdf.js';
import { api } from '@/lib/api.js';
import { Alert, Field, Spinner, downloadJSON } from '@/components/ui/index.jsx';

export default function DataLakePage() {
  const { course } = useOutletContext();
  const allItems = useStore((s) => s.items);
  const items = allItems.filter((i) => i.courseId === course.id);
  const server = useStore((s) => s.server);
  const sources = items.filter((i) => i.type === 'source');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [files, setFiles] = useState(null);
  const [src, setSrc] = useState({ title: '', text: '' });

  const counts = useMemo(() => {
    const c = {};
    for (const it of items) c[it.type] = (c[it.type] || 0) + 1;
    return c;
  }, [items]);
  const qCount = items.reduce((n, it) => n + (it.data?.questions?.length || 0) + (it.data?.cases?.reduce((m, c) => m + c.questions.length, 0) || 0), 0);

  const storage = server?.storage;
  const on = serverStorageOn();

  async function run(label, fn) {
    setBusy(label);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ tone: 'error', text: e.message });
    } finally {
      setBusy('');
    }
  }

  function importJSON(file) {
    run('Importing…', async () => {
      const data = JSON.parse(await file.text());
      let res;
      if (data.format === 'examprep-datalake') {
        // Items from the Python extractor have no courseId yet → attach to this course.
        const itemsIn = (data.items || []).map((it) => ({
          ...it,
          id: it.id || uid('i_'),
          courseId: it.courseId || course.id,
          scope: it.scope || { chapterIds: [], topicIds: [] },
          createdAt: it.createdAt || Date.now(),
          ...(it.type !== 'source' && it.data?.questions ? { data: normalizeQuestions(it.data) } : {}),
        }));
        res = mergeData({ courses: data.courses || [], items: itemsIn, attempts: data.attempts || [] });
        syncWithServer(); // upload what was imported
      } else if (Array.isArray(data.questions) || Array.isArray(data)) {
        const norm = normalizeQuestions(data);
        addItem({ courseId: course.id, type: 'pyq', mode: 'chapter', language: course.language, scope: { chapterIds: [], topicIds: [] }, title: `Imported: ${file.name}`, data: norm });
        res = { items: 1, courses: 0, attempts: 0 };
      } else throw new Error('Unknown file. Use an Exam Prep Studio export or the Python extractor output.');
      setMsg({ tone: 'ok', text: `Imported ${res.items} items, ${res.courses} courses, ${res.attempts} attempts.` });
    });
  }

  async function addSourceFile(file) {
    run('Reading file…', async () => {
      const text = file.type === 'application/pdf' ? (await extractPdfText(file)).text : await file.text();
      setSrc({ title: file.name.replace(/\.[^.]+$/, ''), text });
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Data lake</h1>
        <p className="muted mt-1">Everything for this course in one place — generated content, raw source material, and where it is stored.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {TYPES.map((t) => (
          <div key={t.id} className="card p-3">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">{t.short}</div>
            <div className="text-2xl font-bold" style={{ color: t.color }}>
              {counts[t.id] || 0}
            </div>
          </div>
        ))}
      </div>
      <p className="text-sm text-slate-500">{qCount} questions in total.</p>

      {/* Storage */}
      <div className="card space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          {storage?.mode === 'cloudinary' ? <Cloud size={18} className="text-sky-600" /> : <HardDrive size={18} className="text-emerald-700" />}
          <h2 className="font-semibold text-slate-900">Storage</h2>
          <span className="chip">
            .env STORAGE = <b className="ml-1">{storage?.mode || 'unknown'}</b>
          </span>
          {storage?.mode === 'local' && storage.dir && <span className="chip font-mono">{storage.dir}</span>}
          {storage?.mode === 'cloudinary' && storage.cloudName && <span className="chip">cloud: {storage.cloudName}</span>}
          <span className={`chip ${on ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
            auto-sync {on ? 'on' : 'off'}
          </span>
        </div>
        {storage?.note && <Alert tone="warn">{storage.note}</Alert>}
        {!server?.ok && <Alert tone="error">Server not reachable: {server?.error}</Alert>}
        <p className="text-sm text-slate-600">
          Every item is kept in this browser and — when auto-sync is on — also written to the server storage chosen in <code>.env</code> (<code>STORAGE=local</code> for a folder on
          your PC, <code>STORAGE=cloudinary</code> for your Cloudinary account). “Pull” loads everything back, e.g. on another device.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" disabled={!!busy} onClick={() => run('Uploading…', async () => {
            const r = await pushAll((d, n) => setBusy(`Uploading ${d}/${n}…`));
            setMsg({ tone: r.errors.length ? 'warn' : 'ok', text: `Saved ${r.total - r.errors.length}/${r.total} files.${r.errors.length ? ' Errors: ' + r.errors[0] : ''}` });
          })}>
            <CloudUpload size={14} /> Save everything to server storage
          </button>
          <button className="btn" disabled={!!busy} onClick={() => run('Downloading…', async () => {
            const r = await pullAll((d, n) => setBusy(`Reading ${d}/${n}…`));
            setMsg({ tone: 'ok', text: `Pulled: ${r.courses} new courses, ${r.items} new items, ${r.attempts} new attempts.` });
          })}>
            <CloudDownload size={14} /> Pull from server storage
          </button>
          <button className="btn btn-ghost" disabled={!!busy} onClick={() => run('Listing…', async () => setFiles((await api.list(`examprep/${course.id}/`)).files))}>
            List stored files
          </button>
          <button className="btn btn-ghost" onClick={refreshServer}>
            Recheck server
          </button>
          {busy && (
            <span className="flex items-center gap-1.5 text-sm text-slate-500">
              <Spinner size={13} /> {busy}
            </span>
          )}
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {files && (
          <div className="max-h-60 overflow-auto rounded-lg border border-slate-200 text-xs">
            {files.length === 0 && <div className="p-3 text-slate-500">No files stored for this course yet.</div>}
            {files.map((f) => (
              <div key={f.id} className="flex items-center gap-2 border-b border-slate-100 px-3 py-1.5 font-mono">
                <span className="flex-1 truncate">{f.id}</span>
                <span className="text-slate-400">{Math.round((f.bytes || 0) / 1024)} KB</span>
                {f.url && (
                  <a className="text-navy-700 underline" href={f.url} target="_blank" rel="noreferrer">
                    open
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Import / export */}
      <div className="card space-y-3 p-5">
        <h2 className="font-semibold text-slate-900">Import / export</h2>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => downloadJSON(`${course.name.replace(/\W+/g, '-')}-datalake.json`, exportData(course.id))}>
            <Download size={14} /> Export this course
          </button>
          <button className="btn" onClick={() => downloadJSON(`exam-prep-all-${new Date().toISOString().slice(0, 10)}.json`, exportData())}>
            <Download size={14} /> Export everything
          </button>
          <label className="btn cursor-pointer">
            <Upload size={14} /> Import JSON
            <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && importJSON(e.target.files[0])} />
          </label>
        </div>
        <div className="rounded-lg bg-navy-950 p-3 font-mono text-xs leading-relaxed text-slate-200">
          <div className="mb-1 flex items-center gap-1.5 text-slate-400">
            <Terminal size={12} /> Python extractor — PYQ papers / notes PDFs / web pages → importable JSON
          </div>
          pip install -r tools/extractor/requirements.txt
          <br />
          python tools/extractor/extract.py pyq "papers/*.pdf" -o out/pyqs.json
          <br />
          python tools/extractor/extract.py source notes.pdf https://example.com/topic -o out/sources.json
          <br />
          <span className="text-slate-400"># then click “Import JSON” above</span>
        </div>
      </div>

      {/* Sources */}
      <div className="card space-y-3 p-5">
        <h2 className="font-semibold text-slate-900">Source material ({sources.length})</h2>
        <p className="text-sm text-slate-600">Official notes, PYQ papers or web articles. Pick them in the Study studio so the AI uses your material instead of guessing.</p>
        <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
          <div className="space-y-2">
            <Field label="Title">
              <input className="input" value={src.title} onChange={(e) => setSrc({ ...src, title: e.target.value })} placeholder="e.g. GPSC 2019 Wireless paper" />
            </Field>
            <label className="btn w-full cursor-pointer">
              <FileUp size={14} /> Load from PDF / TXT
              <input type="file" accept=".pdf,.txt,.md" className="hidden" onChange={(e) => e.target.files?.[0] && addSourceFile(e.target.files[0])} />
            </label>
            <button
              className="btn btn-primary w-full"
              disabled={!src.title.trim() || src.text.trim().length < 20}
              onClick={() => {
                addItem({ courseId: course.id, type: 'source', mode: 'chapter', language: course.language, scope: { chapterIds: [], topicIds: [] }, title: src.title.trim(), data: { text: src.text } });
                setSrc({ title: '', text: '' });
              }}
            >
              <Plus size={14} /> Add source
            </button>
          </div>
          <textarea className="input h-40 text-xs" placeholder="Paste text here…" value={src.text} onChange={(e) => setSrc({ ...src, text: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          {sources.map((s) => (
            <div key={s.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <span className="flex-1 truncate font-medium">{s.title}</span>
              <span className="text-xs text-slate-400">{(s.data?.text?.length || 0).toLocaleString()} chars</span>
              <button className="btn btn-ghost btn-sm text-red-500" onClick={() => confirm(`Delete source "${s.title}"?`) && deleteItem(s.id)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
