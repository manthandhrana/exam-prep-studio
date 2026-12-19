// Editable units → chapters → topics tree, with optional coverage badges and "study" actions.
import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2, WandSparkles, X } from 'lucide-react';
import { TYPE_BY_ID } from '@/lib/constants.js';

const rid = (p) => p + Math.random().toString(36).slice(2, 9);

function InlineInput({ value, onChange, className = '' }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 outline-none hover:border-slate-200 focus:border-navy-600 focus:bg-white ${className}`}
    />
  );
}

function AddTopic({ onAdd }) {
  const [v, setV] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onAdd(v.trim());
        setV('');
      }}
    >
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="+ add topic" className="w-28 rounded-full border border-dashed border-slate-300 bg-transparent px-2 py-0.5 text-xs outline-none focus:border-navy-600" />
    </form>
  );
}

/**
 * coverage: { [chapterId|topicId]: Set(typeIds) }
 * onStudy(scope) → optional "generate" shortcut
 * fresh: Set of ids just added from an updated syllabus (shown with a NEW badge)
 */
const NEW = <span className="rounded bg-amber-400 px-1 py-px text-[9.5px] font-bold tracking-wide text-amber-950">NEW</span>;

export default function SyllabusEditor({ units, onChange, coverage, onStudy, editable = true, fresh }) {
  const [closed, setClosed] = useState({});
  const set = (fn) => onChange(fn(structuredClone(units)));

  return (
    <div className="space-y-3">
      {units.map((u, ui) => (
        <div key={u.id} className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
            <button className="text-slate-400" onClick={() => setClosed((c) => ({ ...c, [u.id]: !c[u.id] }))}>
              {closed[u.id] ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
            </button>
            <span className="rounded bg-navy-700 px-1.5 py-0.5 text-[11px] font-bold text-white">Unit {ui + 1}</span>
            {editable ? (
              <InlineInput value={u.name} onChange={(v) => set((us) => ((us[ui].name = v), us))} className="flex-1 font-semibold text-slate-800" />
            ) : (
              <span className="flex-1 font-semibold">{u.name}</span>
            )}
            {fresh?.has(u.id) && NEW}
            <span className="text-xs text-slate-400">{u.chapters.length} ch</span>
            {editable && (
              <button className="btn btn-ghost btn-sm text-red-500" title="Delete unit" onClick={() => confirm(`Delete unit "${u.name}"?`) && set((us) => (us.splice(ui, 1), us))}>
                <Trash2 size={13} />
              </button>
            )}
          </div>
          {!closed[u.id] && (
            <div className="divide-y divide-slate-100">
              {u.chapters.map((c, ci) => (
                <div key={c.id} className={`px-3 py-2.5 ${fresh?.has(c.id) ? 'bg-amber-50/70' : ''}`}>
                  <div className="flex items-center gap-2">
                    <span className="w-7 text-right text-xs font-semibold text-slate-400">{ci + 1}.</span>
                    {editable ? (
                      <InlineInput value={c.name} onChange={(v) => set((us) => ((us[ui].chapters[ci].name = v), us))} className="flex-1 font-medium text-slate-800" />
                    ) : (
                      <span className="flex-1 font-medium">{c.name}</span>
                    )}
                    {fresh?.has(c.id) && NEW}
                    {coverage?.[c.id] && (
                      <span className="flex gap-0.5">
                        {[...coverage[c.id]].map((t) => (
                          <span key={t} title={TYPE_BY_ID[t]?.label} className="h-2 w-2 rounded-full" style={{ background: TYPE_BY_ID[t]?.color }} />
                        ))}
                      </span>
                    )}
                    {onStudy && (
                      <button className="btn btn-sm" onClick={() => onStudy({ chapterIds: [c.id], topicIds: [] })}>
                        <WandSparkles size={12} /> Chapter
                      </button>
                    )}
                    {editable && (
                      <button className="btn btn-ghost btn-sm text-red-500" title="Delete chapter" onClick={() => set((us) => (us[ui].chapters.splice(ci, 1), us))}>
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 ml-9 flex flex-wrap items-center gap-1.5">
                    {c.topics.map((t, ti) => {
                      const cov = coverage?.[t.id];
                      return (
                        <span
                          key={t.id}
                          className={`group inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
                            cov
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : fresh?.has(t.id)
                                ? 'border-amber-300 bg-amber-50 text-amber-900'
                                : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {onStudy ? (
                            <button className="hover:underline" title="Study this topic" onClick={() => onStudy({ chapterIds: [c.id], topicIds: [t.id] })}>
                              {t.name}
                            </button>
                          ) : (
                            t.name
                          )}
                          {editable && (
                            <button className="text-slate-300 group-hover:text-red-500" onClick={() => set((us) => (us[ui].chapters[ci].topics.splice(ti, 1), us))}>
                              <X size={11} />
                            </button>
                          )}
                        </span>
                      );
                    })}
                    {editable && <AddTopic onAdd={(name) => set((us) => (us[ui].chapters[ci].topics.push({ id: rid('t_'), name }), us))} />}
                  </div>
                </div>
              ))}
              {editable && (
                <div className="px-3 py-2">
                  <button className="btn btn-ghost btn-sm" onClick={() => set((us) => (us[ui].chapters.push({ id: rid('ch_'), name: 'New chapter', topics: [] }), us))}>
                    <Plus size={13} /> Add chapter
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      {editable && (
        <button className="btn" onClick={() => onChange([...units, { id: rid('u_'), name: 'New unit', chapters: [] }])}>
          <Plus size={14} /> Add unit
        </button>
      )}
    </div>
  );
}
