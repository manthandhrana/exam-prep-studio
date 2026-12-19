import { NavLink, Outlet, Link } from 'react-router-dom';
import { GraduationCap, Settings, LayoutGrid } from 'lucide-react';
import StorageBadge from '@/components/layout/StorageBadge.jsx';

export default function TopLayout() {
  const link = ({ isActive }) => `btn btn-ghost btn-sm text-slate-200 hover:bg-white/10 hover:text-white ${isActive ? 'bg-white/10 text-white' : ''}`;
  return (
    <div className="min-h-full">
      <header className="bg-navy-900 text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-5 py-3">
          <Link to="/" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="rounded-lg bg-gold p-1.5 text-navy-950">
              <GraduationCap size={18} />
            </span>
            Exam Prep Studio
          </Link>
          <nav className="ml-auto flex items-center gap-1">
            <NavLink to="/" end className={link}>
              <LayoutGrid size={14} /> Courses
            </NavLink>
            <NavLink to="/settings" className={link}>
              <Settings size={14} /> Settings
            </NavLink>
          </nav>
          <StorageBadge dark />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">
        <Outlet />
      </main>
    </div>
  );
}
