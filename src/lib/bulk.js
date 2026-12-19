// MCQ mega bank: plan 100–500 questions as many small batches spread over every topic
// in scope, collect them without duplicates, then let a different AI solve each
// question blind to check the answer key.
import { buildPrompt, buildVerifyPrompt } from '@/lib/prompts.js';
import { extractJSON, normalizeQuestions } from '@/lib/json.js';
import { findChapter, findTopic, allChapters } from '@/lib/syllabus.js';

// Different angles so that many batches on the same topic do not repeat each other.
const ANGLES = [
  'core definitions and principles, tested through understanding (not plain recall)',
  'numericals, formulas and unit conversions',
  'comparisons, classifications, exceptions and "which is NOT" traps',
  'real-world applications and on-the-job situations',
  'statement-based, assertion–reason and match-the-following items with subtle traps',
  'standards, values, ranges, years and recent developments that examiners quote',
  'cause → effect, step order / sequence and "what happens if" reasoning',
  'mixed multi-concept questions that join this topic with related topics',
];

/** Every topic covered by a scope (whole course when the scope is empty). */
export function scopeTopics(course, scope = {}) {
  if (scope.topicIds?.length) {
    return scope.topicIds
      .map((id) => findTopic(course, id))
      .filter(Boolean)
      .map(({ chapter, topic }) => ({ chapterId: chapter.id, topicId: topic.id, name: topic.name, chapter: chapter.name }));
  }
  const chapters = scope.chapterIds?.length ? scope.chapterIds.map((id) => findChapter(course, id)).filter(Boolean) : allChapters(course);
  return chapters.flatMap(({ chapter }) =>
    chapter.topics.length
      ? chapter.topics.map((t) => ({ chapterId: chapter.id, topicId: t.id, name: t.name, chapter: chapter.name }))
      : [{ chapterId: chapter.id, topicId: null, name: chapter.name, chapter: chapter.name }]
  );
}

/** Split the bank into batches; each batch gets a group of topics and an angle. */
export function planBatches({ total, batchSize, topics }) {
  const n = Math.max(1, Math.ceil((total * 1.15) / batchSize)); // ~15% extra: duplicates and disputed ones get dropped
  const groups = [];
  if (topics.length >= n) {
    const per = Math.ceil(topics.length / n);
    for (let i = 0; i < topics.length; i += per) groups.push(topics.slice(i, i + per));
  } else {
    for (let i = 0; i < n; i++) groups.push([topics[i % topics.length]]);
  }
  const seenPerTopic = {};
  return groups.map((g, i) => {
    const key = g.map((t) => t.topicId || t.chapterId).join(',');
    const k = (seenPerTopic[key] = (seenPerTopic[key] || 0) + 1);
    const repeats = groups.filter((x) => x.map((t) => t.topicId || t.chapterId).join(',') === key).length;
    return { index: i, topics: g, angle: repeats > 1 ? ANGLES[(k - 1) % ANGLES.length] : null, part: k, parts: repeats };
  });
}

// ---- duplicate detection (cached word sets) ----
const STOP = new Set(['the', 'and', 'for', 'which', 'what', 'with', 'following', 'from', 'that', 'this', 'are', 'is', 'of', 'in', 'to', 'ka', 'ki', 'ke', 'hai', 'kya', 'a', 'an']);
const cache = new WeakMap();
const stemOf = (q) => [q.q, ...(q.statements || []), q.assertion || '', ...(q.listI || [])].join(' ');
function wordsOf(q) {
  let w = cache.get(q);
  if (!w) {
    w = new Set(
      stemOf(q)
        .toLowerCase()
        .replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ')
        .split(/\s+/)
        .filter((x) => x.length > 1 && !STOP.has(x))
    );
    cache.set(q, w);
  }
  return w;
}
function jaccard(a, b) {
  const A = wordsOf(a);
  const B = wordsOf(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function createBank() {
  return { questions: [], duplicates: 0 };
}

/** Add a batch; near-duplicates of questions already in the bank are dropped. */
export function addToBank(bank, questions, site, batch) {
  let added = 0;
  for (const q of questions) {
    if (bank.questions.some((x) => jaccard(x, q) >= 0.7)) {
      bank.duplicates++;
      continue;
    }
    bank.questions.push({ ...q, by: site, batch: batch.index, topic: q.topic || batch.topics[0]?.name || '' });
    added++;
  }
  return added;
}

export const stemsOf = (bank) => bank.questions.map((q) => q.q);

/** Generation request for one batch. */
export function batchRequest({ course, batch, batchSize, mix, formats, language, extra, sources, avoid, totalBatches, total }) {
  const chapterIds = [...new Set(batch.topics.map((t) => t.chapterId))];
  const topicIds = batch.topics.map((t) => t.topicId).filter(Boolean);
  const note = [
    `BATCH ${batch.index + 1} of ${totalBatches} of a ${total}-question bank. Cover ONLY these topic(s), spread evenly: ${batch.topics.map((t) => `"${t.name}" (${t.chapter})`).join('; ')}.`,
    batch.angle ? `This topic gets ${batch.parts} batches; this is part ${batch.part}. Focus this batch on: ${batch.angle}.` : '',
    'Set "topic" of every question to the exact topic name above.',
  ]
    .filter(Boolean)
    .join(' ');
  return buildPrompt({
    course,
    scope: { chapterIds, topicIds },
    mode: 'chapter',
    type: 'mcq',
    count: batchSize,
    mix,
    formats,
    language,
    extra,
    sources: sources ? sources.slice(0, 15000) : '',
    quality: 'topper',
    batchNote: note,
    avoid,
  });
}

export function parseBatch(text) {
  const { data } = extractJSON(text);
  const { questions } = normalizeQuestions(data);
  if (questions.length < 3) throw new Error('The answer had too few questions (it may have been cut off).');
  return questions;
}

// ---- blind cross-check ----
export function verifyChunks(bank, size = 25) {
  const bySite = {};
  bank.questions.forEach((q, i) => (bySite[q.by] = bySite[q.by] || []).push(i));
  const chunks = [];
  for (const [author, idx] of Object.entries(bySite)) {
    for (let i = 0; i < idx.length; i += size) chunks.push({ author, indexes: idx.slice(i, i + size) });
  }
  return chunks;
}

export function verifyRequest(course, bank, chunk) {
  return buildVerifyPrompt({ course, questions: chunk.indexes.map((i) => bank.questions[i]) });
}

export function parseVerify(text) {
  const { data } = extractJSON(text);
  const list = Array.isArray(data) ? data : data?.checks || data?.results || [];
  const checks = list
    .map((c) => {
      let a = c.answer;
      if (typeof a === 'string') a = 'ABCD'.indexOf(a.trim().toUpperCase()[0]);
      return { n: Number(c.n ?? c.q ?? c.question), answer: Number(a), sure: c.sure !== false, issue: String(c.issue || '').trim() };
    })
    .filter((c) => c.n >= 1 && c.answer >= 0 && c.answer <= 3);
  if (!checks.length) throw new Error('The checker answer had no results.');
  return checks;
}

const NO_ISSUE = /^(none|no issue|fine|ok|n\/a|-)?\.?$/i;

/** Mark each question verified / disputed from the checker's answers. */
export function applyVerify(bank, chunk, checks, verifier) {
  let ok = 0;
  let bad = 0;
  chunk.indexes.forEach((qi, j) => {
    const q = bank.questions[qi];
    const c = checks.find((x) => x.n === j + 1);
    if (!c) return;
    const issue = NO_ISSUE.test(c.issue) ? '' : c.issue;
    if (c.answer === q.answer && !issue) {
      q.verifiedBy = verifier;
      delete q.disputed;
      ok++;
    } else {
      q.disputed = { by: verifier, answer: c.answer, issue, sure: c.sure };
      bad++;
    }
  });
  return { ok, bad };
}

/** Final list: drop disputed (optional), trim extras evenly across topics, easy → very hard. */
export function finalQuestions(bank, total, { dropDisputed = true } = {}) {
  const disputed = bank.questions.filter((q) => q.disputed);
  let list = dropDisputed ? bank.questions.filter((q) => !q.disputed) : [...bank.questions];
  if (list.length > total) {
    const groups = {};
    list.forEach((q) => (groups[q.topic] = groups[q.topic] || []).push(q));
    let extra = list.length - total;
    while (extra > 0) {
      const biggest = Object.values(groups).sort((a, b) => b.length - a.length)[0];
      biggest.pop();
      extra--;
    }
    list = Object.values(groups).flat();
  }
  const order = { easy: 0, medium: 1, hard: 2, 'very-hard': 3 };
  list.sort((a, b) => (order[a.difficulty] ?? 1) - (order[b.difficulty] ?? 1));
  return { questions: list, disputed: dropDisputed ? disputed : [] };
}
