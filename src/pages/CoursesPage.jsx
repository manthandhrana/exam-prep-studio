import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Trash2, BookOpen, Sparkles, CalendarDays, Layers, EyeOff, Eye } from 'lucide-react';
import { useStore, deleteCourse, mergeData, alsoDeletedNote, syncWithServer, hiddenPublicCount, showHiddenPublic } from '@/lib/store.js';
import VisibilityToggle from '@/components/course/VisibilityToggle.jsx';
import { daysUntil, overallStats } from '@/lib/bank.js';
import { countTopics } from '@/lib/syllabus.js';
import { buildSample } from '@/lib/sample.js';
import { Empty } from '@/components/ui/index.jsx';

export default function CoursesPage() {
  const { courses, items, attempts } = useStore();
  const navigate = useNavigate();
  const [hiddenCount, setHiddenCount] = useState(0);
  const refreshHidden = () => hiddenPublicCount().then(setHiddenCount);
  useEffect(() => {
    refreshHidden();
  }, []);

  function loadSample() {
    const { course, items: sampleItems } = buildSample();
    mergeData({ courses: [course], items: sampleItems });
    syncWithServer(); // upload it now
    navigate(`/c/${course.id}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Your courses</h1>
          <p className="muted mt-1">One course per exam. Add the syllabus once — then generate notes, quick sheets, MCQs, PYQs and mock tests topic-wise or chapter-wise.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hiddenCount > 0 && (
            <button className="btn btn-ghost" onClick={() => showHiddenPublic().then(refreshHidden)} title="Shared courses / notes you hid">
              <Eye size={15} /> Show {hiddenCount} hidden shared
            </button>
          )}
          {!courses.some((c) => c.id === 'c_sample') && (
            <button className="btn" onClick={loadSample}>
              <Sparkles size={15} /> Load sample course
            </button>
          )}
          <Link to="/new" className="btn btn-primary">
            <Plus size={15} /> New course
          </Link>
        </div>
      </div>

      {courses.length === 0 ? (
        <Empty
          icon={BookOpen}
          title="No courses yet"
          action={
            <div className="flex gap-2">
              <button className="btn" onClick={loadSample}>
                <Sparkles size={15} /> Explore the sample
              </button>
              <Link to="/new" className="btn btn-primary">
                <Plus size={15} /> Create from your syllabus
              </Link>
            </div>
          }
        >
          Create a course like “Wireless PSI and Technical Operator”, paste or upload its syllabus, and the AI builds the study structure.
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => {
            const days = daysUntil(c.examDate);
            const n = items.filter((i) => i.courseId === c.id).length;
            const st = overallStats(c, attempts);
            return (
              <div key={c.id} className="card group flex flex-col p-4 transition hover:shadow-md">
                <Link to={`/c/${c.id}`} className="flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-bold leading-snug text-slate-900 group-hover:text-navy-700">{c.name}</h2>
                    {days !== null && days >= 0 && (
                      <span className={`shrink-0 rounded-lg px-2 py-1 text-center text-xs font-bold ${days <= 7 ? 'bg-amber-100 text-amber-800' : 'bg-navy-700 text-white'}`}>
                        {days}
                        <span className="block text-[9px] font-medium opacity-80">days</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                    <span className="chip">
                      <Layers size={11} /> {c.units?.length || 0} units · {countTopics(c)} topics
                    </span>
                    <span className="chip">
                      <BookOpen size={11} /> {n} saved
                    </span>
                    {st.answered > 0 && <span className="chip">{st.pct}% right · {st.answered} Qs</span>}
                    {c.examDate && (
                      <span className="chip">
                        <CalendarDays size={11} /> {c.examDate}
                      </span>
                    )}
                  </div>
                </Link>
                <div className="mt-4 flex items-center justify-between gap-2">
                  <VisibilityToggle course={c} />
                  {c.publicCopy ? (
                    <button
                      className="btn btn-ghost btn-sm text-slate-400 hover:text-red-600"
                      onClick={() => confirm(`Hide "${c.name}" from your courses? It stays on the website for others; you can show it again here.`) && Promise.resolve(deleteCourse(c.id)).then(refreshHidden)}
                    >
                      <EyeOff size={13} /> Hide
                    </button>
                  ) : (
                    <button
                      className="btn btn-ghost btn-sm text-slate-400 hover:text-red-600"
                      onClick={() =>
                        confirm(`Delete "${c.name}" and everything generated for it?${c.visibility === 'public' ? ' It is removed from the website for everyone too.' : ''}${alsoDeletedNote()}`) &&
                        deleteCourse(c.id)
                      }
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
