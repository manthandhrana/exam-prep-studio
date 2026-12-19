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
  const lines = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const l = raw.replace(/\s+/g, ' ').trim();
    if (!l) continue;
    // A line wrapped in the PDF: it continues in lower case, or the previous one ends with a comma.
    const listItem = /^([a-z]|[ivxlc]+)[.)]\s/.test(l); // "a) Diodes", "iv. Transistors"
    if (lines.length && !listItem && (/^[a-z(]/.test(l) || /[,(&]$/.test(lines[lines.length - 1]))) lines[lines.length - 1] += ' ' + l;
    else lines.push(l);
  }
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
  // Split "a, b; c – d" into topics, but not inside brackets: "Multiplexing (TDM, FDM)".
  const splitTopics = (s) => {
    const parts = [];
    let cur = '';
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
      const dash = /\s/.test(s[i - 1] || '') && /[-–]/.test(ch) && /\s/.test(s[i + 1] || '');
      if (!depth && (/[,;•●▪]/.test(ch) || dash)) {
        parts.push(cur);
        cur = '';
      } else cur += ch;
    }
    parts.push(cur);
    return parts.map((x) => x.replace(/^[\s.\-–:]+|[\s.]+$/g, '')).filter((x) => x.length > 1);
  };
  // "THEORY OF COMPUTATION (TOC)" → "Theory of Computation (TOC)"
  const tidy = (s) => {
    if (s.length <= 4 || s !== s.toUpperCase() || !/[A-Z]{3}/.test(s)) return s;
    return s
      .replace(/\([^)]*\)|[^()]+/g, (part) => (part.startsWith('(') ? part : part.toLowerCase().replace(/(^|[\s/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())))
      .replace(/(?<=\s)(And|Of|The|In|For|To|With|On)(?=\s)/g, (w) => w.toLowerCase());
  };

  for (const raw of lines) {
    const line = raw.replace(/^[•●▪\-–*]\s*/, '');
    const isUnit =
      /^(unit|part|paper|section|subject|module)\b[\s\-–:]*[\divxlc]*/i.test(line) ||
      (line.length <= 60 && line === line.toUpperCase() && /[A-Z]/.test(line) && !/[,;]/.test(line));
    if (isUnit) {
      unit = { name: tidy(line.replace(/[:\-–]+$/, '').trim()), chapters: [] };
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

// ---------------------------------------------------------------- merging an updated syllabus
// A second syllabus (new PDF, revised notification) is merged INTO the existing structure:
// everything already there keeps its id (so notes, MCQs and progress stay linked) and only
// units / chapters / topics that are not there yet are added, in the official order.
const STOP = new Set(['and', 'of', 'the', 'in', 'to', 'for', 'its', 'their', 'with', 'a', 'an', 'on', 'etc', 'basic', 'basics', 'introduction', 'fundamentals', 'concept', 'concepts']);

function normName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^\s*(unit|part|paper|section|module|chapter|topic|ch)\b\.?\s*([0-9]+|[ivxlc]+\b)?\s*[-–:.)]*\s*/i, '')
    .replace(/^\s*\(?([0-9]+(\.[0-9]+)*|[ivx]+|[a-h])[.)\-:]\s+/i, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function nameTokens(s) {
  return new Set(
    normName(s)
      .split(' ')
      .filter((w) => w && !STOP.has(w))
      .map((w) => (w.length > 3 ? w.replace(/(?<!s)s$/, '') : w))
  );
}

/** 0…1: how surely two syllabus names mean the same thing. */
export function nameSimilarity(a, b) {
  const na = normName(a);
  const nb = normName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const A = nameTokens(a);
  const B = nameTokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  const jaccard = inter / (A.size + B.size - inter);
  // "Inverting amplifier" vs "Non-inverting amplifier": opposite things.
  const neg = (X, Y) => [...X].some((w) => NEGATIONS.has(w) && !Y.has(w));
  if (neg(A, B) || neg(B, A)) return Math.min(jaccard, 0.5);
  const small = Math.min(A.size, B.size);
  if (inter === small && small >= 2) return Math.max(jaccard, 0.8); // "Computer Networks" ⊂ "Computer Networks and Security"
  return jaccard;
}

const NEGATIONS = new Set(['non', 'anti', 'un', 'without', 'not']);
// A chapter may be named a bit differently; a topic must be (nearly) the same words —
// an extra topic is easy to delete, a lost one is not noticed.
const SAME_CHAPTER = 0.6;
const SAME_TOPIC = 0.85;

function bestMatch(list, name, nameOf, min) {
  let best = null;
  let score = min;
  for (const x of list) {
    const s = nameSimilarity(nameOf(x), name);
    if (s >= score) {
      best = x;
      score = s;
    }
  }
  return best;
}

function insertAfter(arr, afterId, item) {
  const i = afterId ? arr.findIndex((x) => x.id === afterId) : -1;
  if (i >= 0) arr.splice(i + 1, 0, item);
  else arr.push(item);
}

/**
 * @returns {{ units, fresh:Set<string>, added:{units:number, chapters:number, topics:number},
 *             changes:[{unit, chapter, newUnit, newChapter, topics:string[]}], missing:string[] }}
 *   fresh = ids of everything added (to highlight); missing = existing chapters the new syllabus does not mention (kept).
 */
export function mergeSyllabus(existing, incoming) {
  const units = structuredClone(existing || []);
  const fresh = new Set();
  const matched = new Set();
  const chapters = () => units.flatMap((u) => u.chapters.map((c) => ({ u, c })));

  for (const iu of withIds(incoming)) {
    let target = bestMatch(units, iu.name, (u) => u.name, SAME_CHAPTER);
    const hits = iu.chapters.map((ic) => bestMatch(chapters(), ic.name, (x) => x.c.name, SAME_CHAPTER));

    // New topics of chapters that already exist.
    iu.chapters.forEach((ic, i) => {
      const hit = hits[i];
      if (!hit) return;
      matched.add(hit.c.id);
      let prev = null;
      for (const it of ic.topics) {
        const same = hit.c.topics.find((t) => nameSimilarity(t.name, it.name) >= SAME_TOPIC);
        if (same) {
          prev = same.id;
          continue;
        }
        const t = { id: rid('t_'), name: it.name };
        insertAfter(hit.c.topics, prev, t);
        fresh.add(t.id);
        prev = t.id;
      }
    });

    // New chapters: into the same unit (by name, else where most of its known chapters are), else a new unit.
    if (!hits.every(Boolean)) {
      if (!target) {
        const votes = new Map();
        for (const h of hits) if (h) votes.set(h.u, (votes.get(h.u) || 0) + 1);
        target = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      }
      if (!target) {
        target = { id: rid('u_'), name: iu.name, chapters: [] };
        units.push(target);
        fresh.add(target.id);
      }
      let prev = null;
      iu.chapters.forEach((ic, i) => {
        // A chapter added a moment ago (listed twice in the new syllabus) is reused.
        const hit = hits[i] || bestMatch(chapters(), ic.name, (x) => x.c.name, SAME_CHAPTER);
        if (hit) {
          if (hit.u === target) prev = hit.c.id;
          if (!hits[i]) {
            for (const it of ic.topics) {
              if (hit.c.topics.some((t) => nameSimilarity(t.name, it.name) >= SAME_TOPIC)) continue;
              const t = { id: rid('t_'), name: it.name };
              hit.c.topics.push(t);
              fresh.add(t.id);
            }
          }
          return;
        }
        const c = { id: rid('ch_'), name: ic.name, topics: [] };
        for (const it of ic.topics) {
          if (c.topics.some((t) => nameSimilarity(t.name, it.name) >= SAME_TOPIC)) continue;
          c.topics.push({ id: rid('t_'), name: it.name });
        }
        insertAfter(target.chapters, prev, c);
        fresh.add(c.id);
        c.topics.forEach((t) => fresh.add(t.id));
        prev = c.id;
      });
    }
  }

  const changes = [];
  const added = { units: 0, chapters: 0, topics: 0 };
  for (const u of units) {
    if (fresh.has(u.id)) added.units++;
    for (const c of u.chapters) {
      const topics = c.topics.filter((t) => fresh.has(t.id)).map((t) => t.name);
      if (fresh.has(c.id)) added.chapters++;
      added.topics += topics.length;
      if (fresh.has(c.id) || topics.length) changes.push({ unit: u.name, chapter: c.name, newUnit: fresh.has(u.id), newChapter: fresh.has(c.id), topics });
    }
  }
  const missing = (existing || []).flatMap((u) => u.chapters).filter((c) => !matched.has(c.id)).map((c) => c.name);
  return { units, fresh, added, changes, missing };
}

/** Names-only outline of a structure, for prompts. */
export function outlineText(units, max = 12000) {
  const out = (units || [])
    .map((u) => `${u.name}\n${u.chapters.map((c) => `  - ${c.name}: ${c.topics.map((t) => t.name).join('; ')}`).join('\n')}`)
    .join('\n');
  return out.length > max ? out.slice(0, max) + '\n…' : out;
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
    // Grouped by chapter: several topics of one chapter are listed together.
    const byChapter = new Map();
    for (const f of topics) {
      if (!byChapter.has(f.chapter.id)) byChapter.set(f.chapter.id, { ...f, picked: [] });
      byChapter.get(f.chapter.id).picked.push(f.topic);
    }
    for (const { unit, chapter, picked } of byChapter.values()) {
      lines.push(`Unit: ${unit.name}\nChapter: ${chapter.name}`);
      lines.push(picked.length === 1 ? `Topic: ${picked[0].name}` : `Topics (cover EVERY one of these ${picked.length} fully, in this order): ${picked.map((t) => t.name).join('; ')}`);
      const others = chapter.topics.filter((t) => !picked.some((p) => p.id === t.id)).map((t) => t.name);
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
  if (topics.length > 1) {
    const ch = topics[0].chapter;
    if (topics.every((t) => t.chapter.id === ch.id) && topics.length === ch.topics.length) return `${ch.name} (all ${topics.length} topics)`;
    const names = topics.map((t) => t.topic.name);
    return names.length <= 3 ? names.join(' + ') : `${names.slice(0, 2).join(' + ')} +${names.length - 2} more`;
  }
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
