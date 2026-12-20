// Library: everything generated, laid out like the syllabus — unit → chapter → topic, and under
// every topic what it has (notes, quick sheet, MCQs…). Items made for a whole chapter, for
// several topics together or across chapters get their own rows. Topics with nothing yet show a
// "Generate" link, so the gaps are visible. A sticky outline on the left jumps to any chapter.
import { useMemo, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Search, WandSparkles, Cloud, HardDrive, CircleAlert, ChevronDown, ChevronRight, Plus, Layers, Globe } from 'lucide-react';
import { useStore, storeId } from '@/lib/store.js';
import { TYPES, TYPE_BY_ID, LANGUAGES, SITE_BY_ID, DEPTHS, DIFF_BY_ID } from '@/lib/constants.js';
import { findChapter, findTopic } from '@/lib/syllabus.js';
import { Empty, Segmented } from '@/components/ui/index.jsx';
import Icon from '@/components/ui/Icon.jsx';

const TYPE_ORDER = Object.fromEntries(TYPES.map((t, i) => [t.id, i]));
const DEPTH_ORDER = { 'very-deep': 0, deep: 1, quick: 2 };
// Notes first, then quick sheet, MCQs…; the deepest notes first; then the newest.
const byTypeThenNew = (a, b) =>
  (TYPE_ORDER[a.type] ?? 99) - (TYPE_ORDER[b.type] ?? 99) ||
  (DEPTH_ORDER[a.depth] ?? 3) - (DEPTH_ORDER[b.depth] ?? 3) ||
  (b.createdAt || 0) - (a.createdAt || 0);

function searchText(it) {
  return (it.title + ' ' + JSON.stringify(it.data || '')).toLowerCase();
}

/** Where an item belongs in the syllabus. */
function placeOf(course, it) {
  const sc = it.scope || {};
  const topics = (sc.topicIds || []).map((id) => findTopic(course, id)).filter(Boolean);
  if (topics.length === 1) return { kind: 'topic', chapterId: topics[0].chapter.id, topicId: topics[0].topic.id };
  if (topics.length > 1) {
    const chapters = [...new Set(topics.map((t) => t.chapter.id))];
    return chapters.length === 1 ? { kind: 'several', chapterId: chapters[0], topics } : { kind: 'across', topics };
  }
  const chapters = (sc.chapterIds || []).map((id) => findChapter(course, id)).filter(Boolean);
  // Topic ids that are no longer in the syllabus: kept under their chapter.
  if (chapters.length === 1) return { kind: sc.topicIds?.length ? 'several' : 'chapter', chapterId: chapters[0].chapter.id, topics: [] };
  if (chapters.length > 1) return { kind: 'across', chapters };
  return { kind: 'other' };
}

/** "Notes · Very very deep", "MCQs · Hard", "Quick sheet"… — the topic is already the heading. */
function shortLabel(it) {
  const t = TYPE_BY_ID[it.type];
  if (it.report?.target) return `MCQ mega bank · ${it.report.target} MCQs`;
  const bits = [t?.short || it.type];
  if (it.type === 'notes' && it.depth) bits.push(DEPTHS.find((d) => d.id === it.depth)?.label);
  if (it.difficulty && it.difficulty !== 'mixed') bits.push(DIFF_BY_ID[it.difficulty]?.label);
  if (it.mode === 'revision') bits.push('chapter revision');
  return bits.filter(Boolean).join(' · ');
}

function countOf(it) {
  const t = TYPE_BY_ID[it.type];
  const n = it.data?.questions?.length || it.data?.problems?.length || it.data?.cases?.length || it.data?.sections?.length || 0;
  const unit = t?.kind === 'doc' ? 'sections' : t?.kind === 'cases' ? 'cases' : t?.kind === 'problems' ? 'problems' : 'questions';
  return `${n} ${unit}`;
}

const day = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

function ItemRow({ it, sync, label, detail }) {
  const t = TYPE_BY_ID[it.type];
  const sy = sync[storeId.item(it)];
  const parts = it.title?.match(/\((\d+)\/(\d+) parts\)/);
  const partsDone = parts && Number(parts[1]) >= Number(parts[2]);
  return (
    <Link to={it.id} title={it.title} className="group flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 transition hover:border-navy-600/40 hover:shadow-sm">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white" style={{ background: t?.color }}>
        <Icon name={t?.icon} size={14} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="text-[13px] leading-snug font-semibold text-slate-800 group-hover:text-navy-700">{label}</span>
          {parts && (
            <span className={`rounded px-1 text-[10px] font-semibold ${partsDone ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`} title={partsDone ? 'Every part written' : 'Some parts are missing — open it to finish them'}>
              {parts[1]}/{parts[2]} parts
            </span>
          )}
          {it.report?.judge && <span className="rounded bg-violet-50 px-1 text-[10px] font-semibold text-violet-700">reviewed</span>}
          {it.publicCopy && <Globe size={11} className="text-sky-600" title="From a shared course" />}
        </span>
        {detail && <span className="mt-0.5 block text-[11px] leading-snug text-slate-600">{detail}</span>}
        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500">
          <span>{countOf(it)}</span>
          {it.language && <span>· {LANGUAGES.find((l) => l.id === it.language)?.short}</span>}
          <span>· {day(it.updatedAt || it.createdAt)}</span>
          {sy?.state === 'saved' && (sy.mode === 'cloudinary' ? <Cloud size={11} className="text-sky-600" /> : <HardDrive size={11} className="text-emerald-600" />)}
          {sy?.state === 'error' && <CircleAlert size={11} className="text-red-500" title={sy.message} />}
        </span>
        {it.sites?.length > 0 && <span className="block truncate text-[11px] text-slate-400">by {it.sites.map((s) => SITE_BY_ID[s]?.label || s).join(' + ')}</span>}
      </span>
    </Link>
  );
}

/** One row of a chapter card: a name on the left, its items on the right. */
function Row({ name, sub, children, muted }) {
  return (
    <div className="grid gap-2 px-4 py-3 md:grid-cols-[13rem_1fr]">
      <div className="min-w-0">
        <div className={`text-[13px] leading-snug font-semibold ${muted ? 'text-slate-400' : 'text-slate-800'}`}>{name}</div>
        {sub && <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>}
      </div>
      <div className="grid gap-2 lg:grid-cols-2">{children}</div>
    </div>
  );
}

export default function LibraryPage() {
  const { course } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const all = useStore((s) => s.items.filter((i) => i.courseId === course.id && i.type !== 'source'));
  const sync = useStore((s) => s.sync);
  const [type, setType] = useState('all');
  const [view, setView] = useState('generated'); // 'generated' | 'syllabus'
  const [closed, setClosed] = useState(() => new Set());
  const q = params.get('q') || '';
  const filtering = Boolean(q.trim()) || type !== 'all';

  const items = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((it) => (type === 'all' || it.type === type) && (!needle || searchText(it).includes(needle)));
  }, [all, type, q]);

  // Sort every item into the syllabus tree.
  const tree = useMemo(() => {
    const byTopic = new Map(); // topicId -> items
    const byChapter = new Map(); // chapterId -> { whole: [], several: [{ it, topics }] }
    const across = [];
    const other = [];
    const chapterSlot = (id) => {
      if (!byChapter.has(id)) byChapter.set(id, { whole: [], several: [] });
      return byChapter.get(id);
    };
    for (const it of items) {
      const p = placeOf(course, it);
      if (p.kind === 'topic') {
        if (!byTopic.has(p.topicId)) byTopic.set(p.topicId, []);
        byTopic.get(p.topicId).push(it);
      } else if (p.kind === 'several') chapterSlot(p.chapterId).several.push({ it, topics: p.topics });
      else if (p.kind === 'chapter') chapterSlot(p.chapterId).whole.push(it);
      else if (p.kind === 'across') across.push({ it, ...p });
      else other.push(it);
    }
    for (const list of byTopic.values()) list.sort(byTypeThenNew);
    for (const s of byChapter.values()) {
      s.whole.sort(byTypeThenNew);
      s.several.sort((a, b) => byTypeThenNew(a.it, b.it));
    }
    across.sort((a, b) => byTypeThenNew(a.it, b.it));

    // Units → chapters with their counts and how many topics have something.
    const units = course.units.map((u) => ({
      unit: u,
      chapters: u.chapters.map((ch) => {
        const slot = byChapter.get(ch.id) || { whole: [], several: [] };
        // A topic is covered by its own items, by a "together" item naming it, or by a whole-chapter item.
        const covered = new Set(ch.topics.filter((t) => byTopic.has(t.id) || slot.whole.length).map((t) => t.id));
        for (const s of slot.several) for (const t of s.topics) covered.add(t.topic.id);
        const count = ch.topics.reduce((n, t) => n + (byTopic.get(t.id)?.length || 0), 0) + slot.whole.length + slot.several.length;
        return { chapter: ch, slot, count, covered: covered.size };
      }),
    }));
    return { byTopic, units, across, other };
  }, [items, course]);

  const totalTopics = course.units.reduce((n, u) => n + u.chapters.reduce((m, c) => m + c.topics.length, 0), 0);
  const coveredTopics = tree.units.reduce((n, u) => n + u.chapters.reduce((m, c) => m + c.covered, 0), 0);
  const showChapter = (c) => c.count > 0 || (view === 'syllabus' && !filtering);
  const generateLink = (ch, t) => `../studio?mode=scratch&chapter=${ch.id}${t ? `&topic=${t.id}` : ''}&type=${type === 'all' ? 'notes' : type}`;

  const toggle = (id) =>
    setClosed((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const jump = (id) => {
    setClosed((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
    setTimeout(() => document.getElementById(`ch-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Concepts & notes</h1>
          <p className="muted mt-1">
            Everything you generated, arranged like your syllabus: unit → chapter → topic. {totalTopics > 0 && <b className="text-slate-700">{coveredTopics} of {totalTopics} topics</b>} have something so far.
          </p>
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
        <Segmented
          size="sm"
          value={view}
          onChange={setView}
          options={[
            { id: 'generated', label: 'Chapters with content' },
            { id: 'syllabus', label: 'Whole syllabus' },
          ]}
        />
        <Segmented size="sm" value={type} onChange={setType} options={[{ id: 'all', label: 'All' }, ...TYPES.filter((t) => !t.hidden).map((t) => ({ id: t.id, label: t.short }))]} />
      </div>

      {!all.length ? (
        <Empty title="Nothing generated yet" action={<Link to="../studio" className="btn btn-primary">Open the study studio</Link>}>
          Generate notes, quick sheets or MCQs in the study studio — they appear here, under their topic.
        </Empty>
      ) : !items.length ? (
        <Empty title="Nothing matches">Try another filter or search.</Empty>
      ) : (
        <div className="flex items-start gap-5">
          {/* Outline */}
          <nav className="sticky top-4 hidden max-h-[calc(100vh-2rem)] w-60 shrink-0 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 lg:block" aria-label="Syllabus outline">
            <div className="mb-2 text-[11px] font-bold tracking-wide text-slate-500 uppercase">Syllabus</div>
            {tree.units.map(({ unit, chapters }) => (
              <div key={unit.id} className="mb-3">
                <div className="mb-1 text-[11px] leading-snug font-semibold text-slate-700">{unit.name}</div>
                {chapters.map((c) => (
                  <button
                    key={c.chapter.id}
                    type="button"
                    disabled={!showChapter(c)}
                    onClick={() => jump(c.chapter.id)}
                    className="flex w-full items-start gap-2 rounded-md px-2 py-1 text-left text-[12px] leading-snug text-slate-600 hover:bg-slate-100 disabled:cursor-default disabled:text-slate-300 disabled:hover:bg-transparent"
                  >
                    <span className="min-w-0 flex-1">{c.chapter.name}</span>
                    {c.count > 0 && <span className="shrink-0 rounded-full bg-navy-700 px-1.5 text-[10px] font-bold text-white">{c.count}</span>}
                  </button>
                ))}
              </div>
            ))}
            {tree.across.length > 0 && (
              <button type="button" onClick={() => document.getElementById('ch-across')?.scrollIntoView({ behavior: 'smooth' })} className="w-full rounded-md px-2 py-1 text-left text-[12px] font-semibold text-slate-700 hover:bg-slate-100">
                Across chapters ({tree.across.length})
              </button>
            )}
          </nav>

          {/* Content */}
          <div className="min-w-0 flex-1 space-y-6">
            {tree.units.map(({ unit, chapters }) => {
              const shown = chapters.filter(showChapter);
              if (!shown.length) return null;
              return (
                <section key={unit.id} className="space-y-3">
                  <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase">{unit.name}</h2>
                  {shown.map(({ chapter: ch, slot, count, covered }) => {
                    const open = !closed.has(ch.id);
                    const topics = ch.topics.filter((t) => tree.byTopic.has(t.id) || !filtering);
                    return (
                      <div key={ch.id} id={`ch-${ch.id}`} className="card scroll-mt-4 overflow-hidden">
                        <button type="button" onClick={() => toggle(ch.id)} className="flex w-full items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-left" aria-expanded={open}>
                          {open ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
                          <span className="min-w-0 flex-1 font-semibold text-slate-900">{ch.name}</span>
                          <span className="shrink-0 text-xs text-slate-500">
                            {ch.topics.length > 0 && `${covered}/${ch.topics.length} topics · `}
                            {count} {count === 1 ? 'item' : 'items'}
                          </span>
                        </button>
                        {open && (
                          <div className="divide-y divide-slate-100">
                            {topics.map((t, i) => {
                              const list = tree.byTopic.get(t.id) || [];
                              return (
                                <Row key={t.id} name={`${i + 1}. ${t.name}`} muted={!list.length}>
                                  {list.length ? (
                                    list.map((it) => <ItemRow key={it.id} it={it} sync={sync} label={shortLabel(it)} />)
                                  ) : (
                                    <Link to={generateLink(ch, t)} className="inline-flex items-center gap-1 self-center text-xs text-slate-400 hover:text-navy-700 lg:col-span-2">
                                      <Plus size={12} /> {slot.whole.length ? 'Only in the whole-chapter item — generate its own' : 'Nothing yet — generate'}
                                    </Link>
                                  )}
                                </Row>
                              );
                            })}
                            {slot.whole.length > 0 && (
                              <Row name="Whole chapter" sub="Covers every topic of this chapter">
                                {slot.whole.map((it) => (
                                  <ItemRow key={it.id} it={it} sync={sync} label={shortLabel(it)} />
                                ))}
                              </Row>
                            )}
                            {slot.several.length > 0 && (
                              <Row name="Several topics together" sub="One item covering the topics named in it">
                                {slot.several.map(({ it, topics: ts }) => (
                                  <ItemRow
                                    key={it.id}
                                    it={it}
                                    sync={sync}
                                    label={shortLabel(it)}
                                    detail={ts.length ? `Topics: ${ts.map((x) => x.topic.name).join(', ')}` : it.title}
                                  />
                                ))}
                              </Row>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </section>
              );
            })}

            {tree.across.length > 0 && (
              <section id="ch-across" className="scroll-mt-4 space-y-3">
                <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-500 uppercase">
                  <Layers size={13} /> Across chapters
                </h2>
                <div className="card grid gap-2 p-3 lg:grid-cols-2">
                  {tree.across.map(({ it, topics, chapters }) => (
                    <ItemRow
                      key={it.id}
                      it={it}
                      sync={sync}
                      label={it.title}
                      detail={
                        topics?.length
                          ? `Topics: ${topics.map((x) => x.topic.name).join(', ')}`
                          : `Chapters: ${(chapters || []).map((x) => x.chapter.name).join(', ')}`
                      }
                    />
                  ))}
                </div>
              </section>
            )}

            {tree.other.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase">Not linked to a chapter</h2>
                <div className="card grid gap-2 p-3 lg:grid-cols-2">
                  {tree.other.map((it) => (
                    <ItemRow key={it.id} it={it} sync={sync} label={it.title} />
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
