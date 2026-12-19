// Course structure helpers: units → chapters → topics.
const rid = (p) => p + Math.random().toString(36).slice(2, 9);

export function withIds(units = []) {
  return units.map((u) => ({
    id: u.id || rid('u_'),
    name: String(u.name || 'Unit').trim(),
    chapters: (u.chapters || []).map((c) => ({
      id: c.id || rid('ch_'),
      name: String(c.name || 'Chapter').trim(),
      topics: (c.topics || [])
        .map((t) => (typeof t === 'string' ? { name: t } : t))
        .filter((t) => t && String(t.name || '').trim())
        .map((t) => ({ id: t.id || rid('t_'), name: String(t.name).trim() })),
    })),
  }));
}

/** Offline fallback: guess a structure from plain syllabus text (no AI). */
export function heuristicParse(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const units = [];
  let unit = null;
  let chapter = null;
  const ensureUnit = (name = 'General') => {
    if (!unit) {
      unit = { name, chapters: [] };
      units.push(unit);
    }
    return unit;
  };
  const ensureChapter = (name = 'Topics') => {
    ensureUnit();
    if (!chapter) {
      chapter = { name, topics: [] };
      unit.chapters.push(chapter);
    }
    return chapter;
  };
  const splitTopics = (s) =>
    s
      .split(/[,;•●▪]|\s[-–]\s/)
      .map((x) => x.replace(/^[\s.\-–:]+|[\s.]+$/g, ''))
      .filter((x) => x.length > 1);

  for (const raw of lines) {
    const line = raw.replace(/^[•●▪\-–*]\s*/, '');
    const isUnit =
      /^(unit|part|paper|section|subject|module)\b[\s\-–:]*[\divxlc]*/i.test(line) ||
      (line.length <= 60 && line === line.toUpperCase() && /[A-Z]/.test(line) && !/[,;]/.test(line));
    if (isUnit) {
      unit = { name: line.replace(/[:\-–]+$/, '').trim(), chapters: [] };
      units.push(unit);
      chapter = null;
      continue;
    }
    const numbered = line.match(/^(?:chapter\s*)?(\d+(?:\.\d+)?|[ivxIVX]+|[a-zA-Z])[.)]\s+(.*)$/);
    const colon = line.match(/^([^:]{3,80}):\s*(.*)$/);
    if (numbered || colon) {
      const body = numbered ? numbered[2] : line;
      const c = body.match(/^([^:]{3,80}):\s*(.*)$/) || colon;
      const name = (c ? c[1] : body).trim();
      const rest = c ? c[2] : '';
      if (numbered && !c && /[,;]/.test(body) && body.length > 60) {
        ensureChapter().topics.push(...splitTopics(body));
        continue;
      }
      ensureUnit();
      chapter = { name, topics: rest ? splitTopics(rest) : [] };
      unit.chapters.push(chapter);
      continue;
    }
    ensureChapter().topics.push(...splitTopics(line));
  }
  for (const u of units) for (const c of u.chapters) if (!c.topics.length) c.topics = [c.name];
  return withIds(units.filter((u) => u.chapters.length));
}

export function allChapters(course) {
  return (course?.units || []).flatMap((u) => u.chapters.map((c) => ({ unit: u, chapter: c })));
}

export function findChapter(course, chapterId) {
  return allChapters(course).find((x) => x.chapter.id === chapterId) || null;
}

export function findTopic(course, topicId) {
  for (const u of course?.units || [])
    for (const c of u.chapters) for (const t of c.topics) if (t.id === topicId) return { unit: u, chapter: c, topic: t };
  return null;
}

export function countTopics(course) {
  return allChapters(course).reduce((n, x) => n + x.chapter.topics.length, 0);
}

/** scope = { unitId?, chapterIds: [], topicIds: [] } */
export function describeScope(course, scope = {}) {
  const lines = [];
  const topics = (scope.topicIds || []).map((id) => findTopic(course, id)).filter(Boolean);
  if (topics.length) {
    for (const { unit, chapter, topic } of topics) {
      lines.push(`Unit: ${unit.name}\nChapter: ${chapter.name}\nTopic: ${topic.name}`);
      const others = chapter.topics.filter((t) => t.id !== topic.id).map((t) => t.name);
      if (others.length) lines.push(`(Other topics in this chapter, for context only: ${others.join('; ')})`);
    }
    return lines.join('\n');
  }
  const chapters = (scope.chapterIds || []).map((id) => findChapter(course, id)).filter(Boolean);
  for (const { unit, chapter } of chapters) {
    lines.push(`Unit: ${unit.name} › Chapter: ${chapter.name}\n  Topics: ${chapter.topics.map((t) => t.name).join('; ')}`);
  }
  return lines.join('\n') || `Whole course: ${course.name}`;
}

export function scopeTitle(course, scope = {}) {
  const topics = (scope.topicIds || []).map((id) => findTopic(course, id)).filter(Boolean);
  if (topics.length === 1) return topics[0].topic.name;
  if (topics.length > 1) return `${topics.length} topics`;
  const chapters = (scope.chapterIds || []).map((id) => findChapter(course, id)).filter(Boolean);
  if (chapters.length === 1) return chapters[0].chapter.name;
  if (chapters.length > 1) return chapters.map((c) => c.chapter.name).slice(0, 3).join(' + ') + (chapters.length > 3 ? ` +${chapters.length - 3}` : '');
  return course.name;
}

/** Unit ids touched by a scope (used for readiness by unit). */
export function scopeUnitIds(course, scope = {}) {
  const ids = new Set();
  for (const id of scope.topicIds || []) {
    const f = findTopic(course, id);
    if (f) ids.add(f.unit.id);
  }
  for (const id of scope.chapterIds || []) {
    const f = findChapter(course, id);
    if (f) ids.add(f.unit.id);
  }
  return [...ids];
}
