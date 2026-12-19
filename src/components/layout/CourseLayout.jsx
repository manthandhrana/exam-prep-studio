// Course workspace: navy sidebar (like a prep-hub) + page outlet.
import { useState } from 'react';
import { NavLink, Outlet, useParams, Navigate, Link, useNavigate } from 'react-router-dom';
import {
  CalendarDays, FolderTree, WandSparkles, BookOpen, Zap, Library, Timer, Database, Search, Settings, ArrowLeft, Menu, X, Layers,
} from 'lucide-react';
import { useStore } from '@/lib/store.js';
import { daysUntil } from '@/lib/bank.js';
import StorageBadge from '@/components/layout/StorageBadge.jsx';
import { useRunningCount } from '@/lib/jobs.js';
import VisibilityToggle from '@/components/course/VisibilityToggle.jsx';

const NAV = [
  { to: '', label: 'Today', icon: CalendarDays, end: true },
  { to: 'syllabus', label: 'Syllabus', icon: FolderTree },
  { to: 'studio', label: 'Study studio (AI)', icon: WandSparkles },
  { to: 'library', label: 'Concepts & notes', icon: BookOpen },
  { to: 'revise', label: 'Revise fast', icon: Zap },
  { to: 'mega', label: 'MCQ mega bank', icon: Layers },
  { to: 'bank', label: 'Question bank', icon: Library },
  { to: 'tests', label: 'Mock tests', icon: Timer },
  { to: 'datalake', label: 'Data lake', icon: Database },
];

export default function CourseLayout() {
  const { courseId } = useParams();
  const course = useStore((s) => s.courses.find((c) => c.id === courseId));
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const aiRunning = useRunningCount();
  if (!course) return <Navigate to="/" replace />;
  const days = daysUntil(course.examDate);

  const sidebar = (
    <aside className="no-print flex h-full w-64 shrink-0 flex-col bg-navy-900 text-slate-200">
      <div className="px-4 pt-4 pb-3">
        <Link to="/" className="mb-3 inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white">
          <ArrowLeft size={12} /> All courses
        </Link>
        <div className="text-[15px] leading-tight font-bold text-white">{course.name}</div>
        {course.exam && course.exam !== course.name && <div className="mt-0.5 text-[11px] text-slate-400">{course.exam}</div>}
        <div className="mt-2">
          <VisibilityToggle course={course} dark />
        </div>
      </div>
      {days !== null && (
        <div className="mx-3 mb-3 flex items-center gap-3 rounded-lg bg-navy-700/70 px-3 py-2">
          <span className={`text-2xl font-extrabold ${days <= 7 ? 'text-gold' : 'text-white'}`}>{Math.max(days, 0)}</span>
          <span className="text-[11px] leading-tight text-slate-300">
            {days >= 0 ? 'days to your exam' : 'days — exam date passed'}
            <br />
            {new Date(course.examDate + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
          </span>
        </div>
      )}
      <form
        className="mx-3 mb-3"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(`library?q=${encodeURIComponent(q)}`);
          setOpen(false);
        }}
      >
        <label className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs ring-1 ring-white/10 focus-within:ring-white/30">
          <Search size={13} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search everything" className="w-full bg-transparent outline-none placeholder:text-slate-500" />
        </label>
      </form>
      <nav className="flex-1 space-y-0.5 px-2">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium transition ${
                isActive ? 'bg-navy-700 text-white ring-1 ring-white/10' : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            <n.icon size={15} /> {n.label}
            {n.to === 'studio' && aiRunning > 0 && (
              <span className="ml-auto rounded-full bg-gold px-1.5 text-[10px] font-bold text-navy-950" title={`${aiRunning} AI job(s) running — see the list in the Study studio`}>
                {aiRunning}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-2 border-t border-white/10 px-4 py-3">
        <StorageBadge dark />
        <Link to="/settings" className="flex items-center gap-1.5 text-[12px] text-slate-400 hover:text-white">
          <Settings size={13} /> Settings
        </Link>
      </div>
    </aside>
  );

  return (
    <div className="print-flow flex h-full">
      <div className="hidden lg:block">{sidebar}</div>
      {open && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          {sidebar}
          <div className="flex-1 bg-slate-900/40" onClick={() => setOpen(false)} />
        </div>
      )}
      <div className="print-flow min-w-0 flex-1 overflow-y-auto">
        <div className="no-print sticky top-0 z-30 flex items-center gap-2 border-b border-slate-200 bg-white/90 px-4 py-2 backdrop-blur lg:hidden">
          <button className="btn btn-ghost btn-sm" onClick={() => setOpen((o) => !o)}>
            {open ? <X size={16} /> : <Menu size={16} />}
          </button>
          <span className="truncate text-sm font-semibold">{course.name}</span>
        </div>
        <main className="print-full mx-auto max-w-6xl px-5 py-6">
          <Outlet context={{ course }} />
        </main>
      </div>
    </div>
  );
}
