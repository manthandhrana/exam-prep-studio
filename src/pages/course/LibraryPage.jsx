import { useMemo, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Search, WandSparkles, Cloud, HardDrive, CircleAlert } from 'lucide-react';
import { useStore, storeId } from '@/lib/store.js';
import { TYPES, TYPE_BY_ID, LANGUAGES, SITE_BY_ID } from '@/lib/constants.js';
import { scopeUnitIds, findChapter } from '@/lib/syllabus.js';
import { Empty, Segmented, TypeBadge } from '@/components/ui/index.jsx';
import Icon from '@/components/ui/Icon.jsx';

function searchText(it) {
  return (it.title + ' ' + JSON.stringify(it.data || '')).toLowerCase();
}

export default function LibraryPage() {
  const { course } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const all = useStore((s) => s.items.filter((i) => i.courseId === course.id && i.type !== 'source'));
  const sync = useStore((s) => s.sync);
  const [type, setType] = useState('all');
  const [unit, setUnit] = useState('all');
  const q = params.get('q') || '';

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter(
      (it) =>
        (type === 'all' || it.type === type) &&
        (unit === 'all' || scopeUnitIds(course, it.scope).includes(unit)) &&
        (!needle || searchText(it).includes(needle))
    );
  }, [all, type, unit, q, course]);

  // Group by first chapter in scope.
  const groups = useMemo(() => {
    const g = new Map();
    for (const it of items) {
      const ch = findChapter(course, it.scope?.chapterIds?.[0]);
      const key = it.scope?.chapterIds?.length > 1 ? 'Multi-chapter' : ch ? `${ch.unit.name} › ${ch.chapter.name}` : 'Other';
      if (!g.has(key)) g.set(key, []);
      g.get(key).push(it);
    }
    return [...g.entries()];
  }, [items, course]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Concepts & notes</h1>
          <p className="muted mt-1">Everything you generated, topic-wise and chapter-wise — open any item to read, practise or save it as PDF.</p>
        </div>
        <Link to="../studio" className="btn btn-primary">
          <WandSparkles size={15} /> Generate more
        </Link>
      </div>

      <div className="card flex flex-wrap items-center gap-3 p-3">
        <label className="flex min-w-56 flex-1 items-center gap-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm">
          <Search size={14} className="text-slate-400" />
          <input
            className="w-full outline-none"
            placeholder="Search titles and content…"
            value={q}
            onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
          />
        </label>
        <select className="input w-auto" value={unit} onChange={(e) => setUnit(e.target.value)}>
          <option value="all">All units</option>
          {course.units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <Segmented size="sm" value={type} onChange={setType} options={[{ id: 'all', label: 'All' }, ...TYPES.filter((t) => !t.hidden).map((t) => ({ id: t.id, label: t.short }))]} />
      </div>

      {!items.length ? (
        <Empty title={all.length ? 'Nothing matches' : 'Nothing generated yet'} action={<Link to="../studio" className="btn btn-primary">Open the study studio</Link>}>
          {all.length ? 'Try another filter or search.' : 'Generate notes, quick sheets or MCQs in the study studio — they appear here.'}
        </Empty>
      ) : (
        groups.map(([label, list]) => (
          <section key={label} className="space-y-2">
            <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase">{label}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((it) => {
                const t = TYPE_BY_ID[it.type];
                const sy = sync[storeId.item(it)];
                const n = it.data?.questions?.length || it.data?.problems?.length || it.data?.cases?.length || it.data?.sections?.length;
                return (
                  <Link key={it.id} to={it.id} className="card group flex gap-3 p-3 transition hover:shadow-md">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: t?.color }}>
                      <Icon name={t?.icon} size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-800 group-hover:text-navy-700">{it.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                        <TypeBadge type={t} small />
                        <span>{n} {t?.kind === 'doc' ? 'sections' : t?.kind === 'cases' ? 'cases' : 'items'}</span>
                        <span>· {LANGUAGES.find((l) => l.id === it.language)?.short}</span>
                        {it.sites?.length > 0 && <span>· {it.sites.map((s) => SITE_BY_ID[s]?.label || s).join(' + ')}</span>}
                        {sy?.state === 'saved' && (sy.mode === 'cloudinary' ? <Cloud size={11} className="text-sky-600" /> : <HardDrive size={11} className="text-emerald-600" />)}
                        {sy?.state === 'error' && <CircleAlert size={11} className="text-red-500" title={sy.message} />}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
