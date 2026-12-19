// Question bank: every question from every saved item, flattened with stable ids,
// plus readiness stats computed from practice attempts.
import { TYPE_BY_ID } from '@/lib/constants.js';
import { scopeUnitIds } from '@/lib/syllabus.js';

export function collectQuestions(course, items) {
  const out = [];
  for (const it of items) {
    if (it.courseId !== course.id) continue;
    const kind = TYPE_BY_ID[it.type]?.kind;
    const unitIds = scopeUnitIds(course, it.scope);
    const base = { itemId: it.id, itemTitle: it.title, type: it.type, unitIds, chapterIds: it.scope?.chapterIds || [], language: it.language };
    if (kind === 'questions' || kind === 'formulas') {
      (it.data?.questions || []).forEach((q, i) => out.push({ ...q, ...base, id: `${it.id}:${i}` }));
    } else if (kind === 'cases') {
      (it.data?.cases || []).forEach((c, ci) =>
        c.questions.forEach((q, qi) => out.push({ ...q, ...base, id: `${it.id}:c${ci}:${qi}`, caseTitle: c.title, scenario: c.scenario, format: q.format || 'direct' }))
      );
    }
  }
  return out;
}

/** Latest answer per question id → { correct, at } */
export function answerHistory(attempts, courseId) {
  const map = new Map();
  for (const a of [...attempts].filter((x) => x.courseId === courseId).sort((x, y) => x.createdAt - y.createdAt)) {
    for (const ans of a.answers || []) map.set(ans.qid, { correct: ans.correct, at: a.createdAt, unitIds: ans.unitIds || [] });
  }
  return map;
}

export function readinessByUnit(course, attempts) {
  const stats = Object.fromEntries((course.units || []).map((u) => [u.id, { answered: 0, right: 0 }]));
  for (const a of attempts) {
    if (a.courseId !== course.id) continue;
    for (const ans of a.answers || []) {
      for (const uid of ans.unitIds || []) {
        if (!stats[uid]) continue;
        stats[uid].answered++;
        if (ans.correct) stats[uid].right++;
      }
    }
  }
  return stats;
}

export function overallStats(course, attempts) {
  let answered = 0;
  let right = 0;
  for (const a of attempts) {
    if (a.courseId !== course.id) continue;
    for (const ans of a.answers || []) {
      answered++;
      if (ans.correct) right++;
    }
  }
  return { answered, right, pct: answered ? Math.round((right / answered) * 100) : 0 };
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T00:00:00');
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((d - now) / 86_400_000);
}

/** { [chapterId|topicId]: Set(typeIds) } — which content exists for each part of the syllabus. */
export function coverageMap(course, items) {
  const map = {};
  const add = (id, type) => (map[id] = map[id] || new Set()).add(type);
  for (const it of items) {
    if (it.courseId !== course.id || it.type === 'source') continue;
    const topicIds = it.scope?.topicIds || [];
    for (const id of topicIds) add(id, it.type);
    for (const chId of it.scope?.chapterIds || []) {
      add(chId, it.type);
      // A chapter-wide item covers every topic in it.
      if (!topicIds.length) {
        for (const u of course.units) for (const c of u.chapters) if (c.id === chId) c.topics.forEach((t) => add(t.id, it.type));
      }
    }
  }
  return map;
}
