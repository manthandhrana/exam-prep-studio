import { Link, useOutletContext } from 'react-router-dom';
import { CalendarDays, Target, BookOpen, FolderTree, ArrowRight, WandSparkles, Timer, CircleCheck, TriangleAlert, CircleAlert, Minus } from 'lucide-react';
import { useStore } from '@/lib/store.js';
import { daysUntil, readinessByUnit, overallStats, coverageMap } from '@/lib/bank.js';
import { countTopics, allChapters } from '@/lib/syllabus.js';
import { TYPE_BY_ID } from '@/lib/constants.js';
import { TypeBadge } from '@/components/ui/index.jsx';

// Status colours always come with a word + icon (never colour alone).
function status(pct, answered) {
  if (!answered) return { label: 'Not tested', color: '#94a3b8', icon: Minus, text: 'text-slate-500' };
  if (pct >= 75) return { label: 'Strong', color: '#15803d', icon: CircleCheck, text: 'text-emerald-700' };
  if (pct >= 50) return { label: 'Revise', color: '#b45309', icon: CircleAlert, text: 'text-amber-700' };
  return { label: 'Weak', color: '#b91c1c', icon: TriangleAlert, text: 'text-red-700' };
}

function Stat({ icon: I, label, value, sub }) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase">
        <I size={13} /> {label}
      </div>
      <div className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export default function TodayPage() {
  const { course } = useOutletContext();
  const items = useStore((s) => s.items.filter((i) => i.courseId === course.id));
  const attempts = useStore((s) => s.attempts.filter((a) => a.courseId === course.id));
  const days = daysUntil(course.examDate);
  const stats = overallStats(course, attempts);
  const readiness = readinessByUnit(course, attempts);
  const cov = coverageMap(course, items);
  const totalTopics = countTopics(course);
  const coveredTopics = course.units.flatMap((u) => u.chapters.flatMap((c) => c.topics)).filter((t) => cov[t.id]).length;
  const uncovered = allChapters(course).filter(({ chapter }) => !cov[chapter.id]);
  const weakest = course.units
    .map((u) => ({ u, ...readiness[u.id] }))
    .filter((x) => x.answered)
    .sort((a, b) => a.right / a.answered - b.right / b.answered)[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Today</h1>
        <p className="muted mt-1">{course.pattern || 'Your progress at a glance.'}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={CalendarDays} label="Days to exam" value={days === null ? '—' : Math.max(days, 0)} sub={course.examDate || 'Set the date on the Syllabus page'} />
        <Stat icon={Target} label="Accuracy" value={stats.answered ? `${stats.pct}%` : '—'} sub={`${stats.answered} questions answered`} />
        <Stat icon={FolderTree} label="Syllabus covered" value={totalTopics ? `${Math.round((coveredTopics / totalTopics) * 100)}%` : '—'} sub={`${coveredTopics} of ${totalTopics} topics have material`} />
        <Stat icon={BookOpen} label="Saved items" value={items.filter((i) => i.type !== 'source').length} sub="notes, sheets, question sets" />
      </div>

      <div className="card p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Readiness by unit</h2>
          <span className="text-xs text-slate-500">
            {stats.answered} questions answered · {stats.pct}% right
          </span>
        </div>
        <div className="space-y-2.5">
          {course.units.map((u, i) => {
            const r = readiness[u.id] || { answered: 0, right: 0 };
            const pct = r.answered ? Math.round((r.right / r.answered) * 100) : 0;
            const st = status(pct, r.answered);
            const notes = items.filter((it) => TYPE_BY_ID[it.type]?.kind === 'doc' && it.scope?.chapterIds?.some((id) => u.chapters.some((c) => c.id === id))).length;
            return (
              <div key={u.id} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3" title={`${u.name}: ${r.right}/${r.answered} right (${pct}%) · ${notes} notes`}>
                <span className="truncate rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700">
                  {i + 1} · {u.name}
                </span>
                <div className="h-2.5 rounded bg-slate-100">
                  <div className="h-2.5 rounded" style={{ width: `${r.answered ? Math.max(pct, 3) : 0}%`, background: st.color }} />
                </div>
                <span className={`flex w-52 items-center gap-1 whitespace-nowrap text-xs ${st.text}`}>
                  <st.icon size={12} />
                  <b>{r.answered ? `${pct}%` : ''}</b> {st.label}
                  <span className="text-slate-400">· {r.answered} Qs · {notes} notes</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Next steps</h2>
          <div className="space-y-2">
            {weakest && (
              <Link to="../tests" className="flex items-center gap-3 rounded-lg border border-red-100 bg-red-50/50 px-3 py-2 text-sm hover:bg-red-50">
                <Timer size={16} className="text-red-700" />
                <span className="flex-1">
                  Practise your weakest unit: <b>{weakest.u.name}</b> ({Math.round((weakest.right / weakest.answered) * 100)}%)
                </span>
                <ArrowRight size={14} />
              </Link>
            )}
            {uncovered.slice(0, 4).map(({ unit, chapter }) => (
              <Link
                key={chapter.id}
                to={`../studio?mode=chapter&chapter=${chapter.id}`}
                className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50"
              >
                <WandSparkles size={16} className="text-navy-700" />
                <span className="flex-1">
                  Make notes for <b>{chapter.name}</b> <span className="text-slate-400">· {unit.name}</span>
                </span>
                <ArrowRight size={14} />
              </Link>
            ))}
            {!weakest && !uncovered.length && <p className="muted">Everything has material. Take a mock test!</p>}
          </div>
        </div>

        <div className="card p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Recently saved</h2>
          <div className="space-y-1.5">
            {items
              .filter((i) => i.type !== 'source')
              .slice(0, 6)
              .map((it) => (
                <Link key={it.id} to={`../library/${it.id}`} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-50">
                  <TypeBadge type={TYPE_BY_ID[it.type]} small />
                  <span className="flex-1 truncate">{it.title}</span>
                  <span className="text-xs text-slate-400">{new Date(it.createdAt).toLocaleDateString()}</span>
                </Link>
              ))}
            {!items.length && (
              <Link to="../studio" className="btn btn-primary">
                <WandSparkles size={14} /> Open the study studio
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
