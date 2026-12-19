import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Printer, Play, Timer, Trash2, Copy, Check, ExternalLink, Cloud, HardDrive, TriangleAlert } from 'lucide-react';
import { useStore, deleteItem, storeId, alsoDeletedNote } from '@/lib/store.js';
import { TYPE_BY_ID, LANGUAGES, SITE_BY_ID, MODES } from '@/lib/constants.js';
import { collectQuestions } from '@/lib/bank.js';
import ItemContent from '@/components/content/ItemContent.jsx';
import PaperView from '@/components/content/PaperView.jsx';
import QuestionView from '@/components/content/QuestionView.jsx';
import { Segmented, TypeBadge, Toggle, copyText } from '@/components/ui/index.jsx';

export default function ItemPage() {
  const { course } = useOutletContext();
  const { itemId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const item = useStore((s) => s.items.find((i) => i.id === itemId));
  const sync = useStore((s) => (item ? s.sync[storeId.item(item)] : null));
  const [tab, setTab] = useState('final');
  const [view, setView] = useState(params.get('view') === 'paper' ? 'paper' : 'cards');
  const [showKey, setShowKey] = useState(true);
  const [showSolutions, setShowSolutions] = useState(true);
  const [copied, setCopied] = useState(false);

  // ?view=paper&print=1 opens the question paper and the print dialog straight away.
  useEffect(() => {
    if (item && params.get('print') === '1') setTimeout(() => window.print(), 600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  if (!item) {
    return (
      <div className="muted">
        Item not found. <Link to="../library" className="text-navy-700 underline">Back to library</Link>
      </div>
    );
  }
  const t = TYPE_BY_ID[item.type];
  const canPractice = t.kind === 'questions' || t.kind === 'cases' || (t.kind === 'formulas' && item.data?.questions?.length > 0);
  const hasPaper = t.kind === 'questions';
  const data = tab === 'final' ? item.data : item.variants?.find((v) => v.site === tab)?.data;
  const qids = canPractice ? collectQuestions(course, [item]).map((q) => q.id) : [];
  const minutes = Math.max(10, Math.round(qids.length * 0.8));

  function printPdf() {
    if (hasPaper && view !== 'paper') {
      setView('paper');
      setTimeout(() => window.print(), 400);
    } else window.print();
  }

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link to="../library" className="btn btn-ghost btn-sm">
          <ArrowLeft size={14} /> Library
        </Link>
        <TypeBadge type={t} />
        <span className="chip">{MODES.find((m) => m.id === item.mode)?.label || item.mode}</span>
        <span className="chip">{LANGUAGES.find((l) => l.id === item.language)?.label}</span>
        {item.sites?.length > 0 && <span className="chip">by {item.sites.map((s) => SITE_BY_ID[s]?.label || s).join(' + ')}</span>}
        {item.report?.judge && <span className="chip border-violet-200 bg-violet-50 text-violet-800">reviewed by {SITE_BY_ID[item.report.judge]?.label}</span>}
        {item.report?.verified > 0 && <span className="chip border-emerald-200 bg-emerald-50 text-emerald-800">✓ {item.report.verified} answer keys cross-checked</span>}
        {sync?.state === 'saved' && (
          <span className="chip border-emerald-200 bg-emerald-50 text-emerald-800">
            {sync.mode === 'cloudinary' ? <Cloud size={11} /> : <HardDrive size={11} />} saved to {sync.mode === 'cloudinary' ? 'Cloudinary' : 'server disk'}
            {sync.url && (
              <a href={sync.url} target="_blank" rel="noreferrer" className="ml-1 underline">
                file
              </a>
            )}
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {canPractice && (
            <>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => navigate('../practice', { state: { qids, title: item.title, mode: 'exam', minutes, negative: 0.25 } })}
                title={`Timed exam: ${minutes} min, −0.25 per wrong answer`}
              >
                <Timer size={13} /> Start test
              </button>
              <button className="btn btn-sm" onClick={() => navigate('../practice', { state: { qids, title: item.title, mode: 'drill' } })}>
                <Play size={13} /> Practise
              </button>
            </>
          )}
          <button className="btn btn-sm" onClick={printPdf}>
            <Printer size={13} /> {hasPaper ? 'Download PDF' : 'Save as PDF'}
          </button>
          <button
            className="btn btn-sm"
            onClick={async () => {
              await copyText(JSON.stringify(item.data, null, 2));
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />} JSON
          </button>
          {Object.entries(item.chatUrls || {}).map(([site, url]) => (
            <a key={site} className="btn btn-sm" href={url} target="_blank" rel="noreferrer" title="Open the AI chat this came from">
              <ExternalLink size={13} /> {SITE_BY_ID[site]?.label}
            </a>
          ))}
          <button
            className="btn btn-sm btn-danger"
            onClick={() => {
              if (confirm(item.publicCopy ? 'Hide this shared item in your browser? It stays on the website for others.' : 'Delete this item?' + alsoDeletedNote())) {
                deleteItem(item.id);
                navigate('../library');
              }
            }}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center gap-3">
        {item.variants?.length > 1 && (
          <Segmented
            size="sm"
            value={tab}
            onChange={setTab}
            options={[{ id: 'final', label: 'Final (merged)' }, ...item.variants.map((v) => ({ id: v.site, label: SITE_BY_ID[v.site]?.label || v.site }))]}
          />
        )}
        {hasPaper && (
          <>
            <Segmented
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { id: 'cards', label: 'Cards' },
                { id: 'paper', label: 'Question paper (PDF)' },
              ]}
            />
            {view === 'paper' && (
              <>
                <Toggle checked={showKey} onChange={setShowKey} label="Answer key" />
                <Toggle checked={showSolutions} onChange={setShowSolutions} label="Solutions" />
              </>
            )}
          </>
        )}
      </div>

      {hasPaper && view === 'paper' && data ? (
        <PaperView title={item.title} course={course} questions={data.questions} showKey={showKey} showSolutions={showSolutions} minutes={minutes} negative={0.25} />
      ) : (
        <>
          {t.kind !== 'doc' && <h1 className="page-title text-center">{item.title}</h1>}
          {data && <ItemContent item={{ ...item, data }} />}
        </>
      )}

      {data?.disputed?.length > 0 && (
        <details className="no-print card mx-auto max-w-3xl p-4">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold text-amber-800">
            <TriangleAlert size={15} /> {data.disputed.length} questions left out — the checking AI disagreed
          </summary>
          <div className="mt-3 space-y-3">
            {data.disputed.map((q, i) => (
              <div key={i} className="space-y-1.5">
                <div className="rounded-md bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                  {SITE_BY_ID[q.disputed.by]?.label || q.disputed.by} says <b>{'ABCD'[q.disputed.answer]}</b> (key: {'ABCD'[q.answer]})
                  {q.disputed.issue ? ` — ${q.disputed.issue}` : ''}
                </div>
                <QuestionView q={q} index={i} />
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
