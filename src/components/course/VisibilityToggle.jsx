// Private / Public switch of a course. Public = everyone who opens this website sees the course
// with its notes, sheets and questions (not your test results, not your AI chat links).
// On someone else's public course it shows "Shared course" instead.
import { Globe, Lock, RotateCcw } from 'lucide-react';
import { useStore, canPublish, setCourseVisibility, republishCourse } from '@/lib/store.js';
import { Spinner } from '@/components/ui/index.jsx';

export default function VisibilityToggle({ course, dark = false }) {
  const pub = useStore((s) => s.publish[course.id]);
  const can = useStore(() => canPublish());
  const tone = dark ? 'text-slate-300' : 'text-slate-500';

  if (course.publicCopy) {
    return (
      <span className={`inline-flex items-center gap-1 text-[11px] ${dark ? 'text-sky-300' : 'text-sky-700'}`} title="A public course shared on this website. Your own changes stay in this browser.">
        <Globe size={11} /> Shared course
      </span>
    );
  }

  const isPub = course.visibility === 'public';
  function toggle() {
    if (!isPub) {
      if (!can) {
        alert('To make a course public, the website storage must be on: enter the access code in Settings first.');
        return;
      }
      const ok = confirm(
        `Make "${course.name}" public?\n\nEveryone who opens this website will see this course with all its notes, quick sheets and questions — also what you add later. ` +
          'Not shared: your test results and your AI chat links.\n\nYou can make it private again at any time.'
      );
      if (!ok) return;
    } else if (!confirm(`Make "${course.name}" private again? It is removed from the website for everyone else.`)) return;
    setCourseVisibility(course.id, !isPub);
  }

  const base = dark ? 'bg-white/10 hover:bg-white/15 text-white ring-1 ring-white/15' : 'border border-slate-200 bg-white hover:border-slate-300';
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <button
        type="button"
        onClick={toggle}
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${base} ${isPub ? (dark ? 'text-emerald-300' : 'text-emerald-700') : ''}`}
        title={isPub ? 'Public: everyone who opens this website sees this course. Click to make it private.' : 'Private: only you see this course. Click to make it public.'}
        aria-pressed={isPub}
      >
        {isPub ? <Globe size={11} /> : <Lock size={11} />} {isPub ? 'Public' : 'Private'}
      </button>
      {pub?.state === 'publishing' && (
        <span className={`inline-flex items-center gap-1 text-[11px] ${tone}`}>
          <Spinner size={10} /> {isPub ? 'publishing' : 'removing'}… {pub.step}
        </span>
      )}
      {pub?.state === 'error' && (
        <span className={`inline-flex items-center gap-1 text-[11px] ${dark ? 'text-red-300' : 'text-red-700'}`} title={pub.message}>
          {isPub ? 'not published' : 'not removed'}: {pub.message}
          <button type="button" className="underline" onClick={() => (isPub ? republishCourse(course.id) : setCourseVisibility(course.id, false))}>
            <RotateCcw size={10} className="inline" /> retry
          </button>
        </span>
      )}
      {pub?.state === 'public' && <span className={`text-[11px] ${tone}`}>published · {pub.items} items</span>}
    </div>
  );
}
