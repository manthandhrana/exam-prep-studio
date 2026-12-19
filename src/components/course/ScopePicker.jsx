// Pick what to study: one topic (scratch), one chapter (chapter / revision), or several chapters (multi).
import { allChapters } from '@/lib/syllabus.js';

export default function ScopePicker({ course, mode, scope, onChange }) {
  const chapters = allChapters(course);
  const chapterId = scope.chapterIds?.[0] || '';
  const current = chapters.find((x) => x.chapter.id === chapterId);

  const chapterSelect = (
    <select
      className="input"
      value={chapterId}
      onChange={(e) => {
        const ch = chapters.find((x) => x.chapter.id === e.target.value);
        onChange({ chapterIds: [e.target.value], topicIds: mode === 'scratch' && ch?.chapter.topics[0] ? [ch.chapter.topics[0].id] : [] });
      }}
    >
      <option value="" disabled>
        Choose a chapter…
      </option>
      {course.units.map((u, ui) => (
        <optgroup key={u.id} label={`Unit ${ui + 1} · ${u.name}`}>
          {u.chapters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.topics.length} topics)
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );

  if (mode === 'multi') {
    const sel = new Set(scope.chapterIds || []);
    const toggle = (id) => {
      const next = new Set(sel);
      next.has(id) ? next.delete(id) : next.add(id);
      onChange({ chapterIds: [...next], topicIds: [] });
    };
    return (
      <div className="max-h-72 space-y-3 overflow-y-auto rounded-lg border border-slate-200 p-3">
        {course.units.map((u, ui) => (
          <div key={u.id}>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 uppercase">
                Unit {ui + 1} · {u.name}
              </span>
              <button
                type="button"
                className="text-[11px] text-navy-600 hover:underline"
                onClick={() => {
                  const ids = u.chapters.map((c) => c.id);
                  const all = ids.every((id) => sel.has(id));
                  const next = new Set(sel);
                  ids.forEach((id) => (all ? next.delete(id) : next.add(id)));
                  onChange({ chapterIds: [...next], topicIds: [] });
                }}
              >
                select unit
              </button>
            </div>
            <div className="grid gap-1 sm:grid-cols-2">
              {u.chapters.map((c) => (
                <label key={c.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-slate-50">
                  <input type="checkbox" checked={sel.has(c.id)} onChange={() => toggle(c.id)} />
                  {c.name}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {chapterSelect}
      {mode === 'scratch' && current && (
        <div className="flex flex-wrap gap-1.5">
          {current.chapter.topics.map((t) => {
            const on = scope.topicIds?.[0] === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChange({ chapterIds: [chapterId], topicIds: [t.id] })}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  on ? 'border-navy-700 bg-navy-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-navy-600'
                }`}
              >
                {t.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
