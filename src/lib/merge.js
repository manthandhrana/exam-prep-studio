// Multi-AI analysis: compare the answers from several AI sites and merge them
// into one final result (no AI needed for this step).
//   notes / quick sheets → the most complete answer is the base; sections the
//                          others covered but it missed are added; last-minute facts are unioned
//   MCQs / PYQs / hard   → union, near-duplicates removed; when two AIs wrote the same
//                          question their answer keys are compared (agree / conflict)
//   problems / cases     → union, near-duplicates removed

const STOP = new Set(['the', 'and', 'for', 'which', 'what', 'with', 'following', 'from', 'that', 'this', 'are', 'is', 'of', 'in', 'to', 'ka', 'ki', 'ke', 'hai', 'kya']);

function words(s) {
  return new Set(
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w))
  );
}

export function similarity(a, b) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

export function scoreDoc(d) {
  let score = (d.lastMinute?.length || 0) + (d.intro ? 2 : 0);
  for (const s of d.sections || []) {
    score += 2;
    for (const b of s.blocks || []) {
      score += 1;
      if (b.type === 'table') score += 2 + Math.min(b.rows?.length || 0, 10) * 0.3;
      if (b.type === 'example' || b.type === 'formula') score += 1.5;
      if (b.type === 'trick' || b.type === 'alert') score += 1;
    }
  }
  return Math.round(score);
}

const stem = (q) => [q.q, ...(q.statements || []), q.assertion || '', ...(q.listI || [])].join(' ');
const answerText = (q) => String(q.options?.[q.answer] || '').trim().toLowerCase();

function mergeQuestions(results) {
  const out = [];
  let duplicates = 0;
  let conflicts = 0;
  for (const r of results) {
    for (const q of r.data.questions || []) {
      const dup = out.find((x) => similarity(stem(x), stem(q)) >= 0.72);
      if (dup) {
        duplicates++;
        dup.alsoBy = [...new Set([...(dup.alsoBy || []), r.site])];
        if (answerText(dup) && answerText(q) && answerText(dup) !== answerText(q)) {
          dup.conflict = true;
          dup.conflictNote = `${r.site} answered "${q.options[q.answer]}"`;
          conflicts++;
        }
        continue;
      }
      out.push({ ...q, by: r.site });
    }
  }
  const order = { easy: 0, medium: 1, hard: 2, 'very-hard': 3 };
  out.sort((a, b) => (order[a.difficulty] ?? 1) - (order[b.difficulty] ?? 1));
  return { questions: out, duplicates, conflicts };
}

function unionBy(results, key, getText) {
  const out = [];
  let duplicates = 0;
  for (const r of results) {
    for (const x of r.data[key] || []) {
      if (out.some((y) => similarity(getText(y), getText(x)) >= 0.7)) {
        duplicates++;
        continue;
      }
      out.push({ ...x, by: r.site });
    }
  }
  return { list: out, duplicates };
}

/**
 * @param {'doc'|'questions'|'problems'|'cases'} kind
 * @param {Array<{site, data}>} results  successful, normalized answers
 * @returns {{ data, report }}
 */
export function mergeResults(kind, results) {
  if (results.length === 1) return { data: results[0].data, report: { single: results[0].site } };
  const perSite = {};

  if (kind === 'doc') {
    const scored = results.map((r) => ({ ...r, score: scoreDoc(r.data) })).sort((a, b) => b.score - a.score);
    scored.forEach((r) => (perSite[r.site] = `${r.data.sections.length} sections · score ${r.score}`));
    const base = structuredClone(scored[0].data);
    let added = 0;
    for (const r of scored.slice(1)) {
      for (const s of r.data.sections) {
        if (!base.sections.some((b) => similarity(b.heading, s.heading) >= 0.45)) {
          base.sections.push({ ...structuredClone(s), from: r.site });
          added++;
        }
      }
      for (const f of r.data.lastMinute || []) {
        if (!base.lastMinute.some((x) => similarity(x, f) >= 0.6)) base.lastMinute.push(f);
      }
    }
    return { data: base, report: { base: scored[0].site, perSite, addedSections: added } };
  }

  if (kind === 'questions') {
    results.forEach((r) => (perSite[r.site] = `${r.data.questions.length} questions`));
    const m = mergeQuestions(results);
    const title = results[0].data.title;
    return { data: { title, questions: m.questions }, report: { perSite, duplicates: m.duplicates, conflicts: m.conflicts } };
  }

  if (kind === 'problems') {
    results.forEach((r) => (perSite[r.site] = `${r.data.problems.length} problems`));
    const m = unionBy(results, 'problems', (p) => p.q);
    return { data: { title: results[0].data.title, problems: m.list }, report: { perSite, duplicates: m.duplicates } };
  }

  if (kind === 'formulas') {
    results.forEach((r) => (perSite[r.site] = `${r.data.formulas.length} formulas · ${r.data.questions.length} questions`));
    const f = unionBy(results, 'formulas', (x) => `${x.name} ${x.latex}`);
    const q = mergeQuestions(results);
    return {
      data: { title: results[0].data.title, formulas: f.list, questions: q.questions },
      report: { perSite, duplicates: f.duplicates + q.duplicates, conflicts: q.conflicts },
    };
  }

  if (kind === 'cases') {
    results.forEach((r) => (perSite[r.site] = `${r.data.cases.length} cases`));
    const m = unionBy(results, 'cases', (c) => c.title + ' ' + c.scenario);
    return { data: { title: results[0].data.title, cases: m.list }, report: { perSite, duplicates: m.duplicates } };
  }

  return { data: results[0].data, report: {} };
}

/** Pick the syllabus structure with the most topics. */
export function bestSyllabus(results) {
  const count = (units) => units.reduce((n, u) => n + u.chapters.reduce((m, c) => m + c.topics.length, 0), 0);
  return [...results].sort((a, b) => count(b.data.units) - count(a.data.units))[0];
}
