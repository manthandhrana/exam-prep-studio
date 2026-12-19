// Turn whatever an AI chat returned into clean, validated data for the renderer.
import { jsonrepair } from 'jsonrepair';
import { FORMAT_BY_ID, DIFF_BY_ID } from '@/lib/constants.js';

// Find the first complete {...} / [...] value, ignoring brackets inside strings.
function balancedSlice(t, start) {
  const open = t[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < t.length; i++) {
    const c = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return t.slice(start, i + 1);
  }
  return null;
}

// LaTeX written inside JSON strings with single backslashes ("\frac", "\mu") is invalid JSON
// or — worse — silently turns "\f", "\t", "\n", "\b", "\r" into control characters.
// Double every backslash that starts a LaTeX command (but leave real escapes like \n alone).
const TEX_AFTER_ESCAPE_LETTER =
  'frac|dfrac|tfrac|times|theta|tau|tan|tanh|text|textbf|textit|to|top|triangle|beta|bar|bf|bmod|binom|big|Big|bigg|nabla|neq|ne|nu|not|notin|newline|rho|right|rightarrow|Rightarrow|rangle|rceil|rfloor|underline|uparrow|Uparrow|upsilon|cup|forall|flat';
function fixLatexEscapes(s) {
  return s
    .replace(/(?<!\\)\\(?=[ac-eg-mo-qsv-zA-Z])/g, '\\\\') // \m \a \s \l \p \o \d \g \e \c \i \k \h \q \v \w \x \y \z and capitals: never valid JSON escapes
    .replace(new RegExp(`(?<!\\\\)\\\\(?=(?:${TEX_AFTER_ESCAPE_LETTER})(?![a-zA-Z]))`, 'g'), '\\\\')
    .replace(/(?<!\\)\\u(?![0-9a-fA-F]{4})/g, '\\\\u');
}

/** True when the JSON in an answer starts but never closes (answer was cut off). */
export function isTruncatedJSON(text) {
  let t = String(text || '').replace(/```(?:json|JSON|javascript)?/g, '');
  const start = t.search(/[{[]/);
  return start >= 0 && !balancedSlice(t, start);
}

export function extractJSON(text) {
  let t = fixLatexEscapes(String(text || '').trim());
  // Prefer the inside of a ```json fence when there is one.
  const fence = t.match(/```(?:json|JSON|javascript)?\s*\n?([\s\S]*?)```/);
  if (fence && /[{[]/.test(fence[1])) t = fence[1].trim();
  t = t.replace(/```(?:json|JSON|javascript)?/g, '');
  const start = t.search(/[{[]/);
  if (start < 0) throw new Error('No JSON found in the answer. Ask the AI to reply with JSON only.');
  const balanced = balancedSlice(t, start);
  if (balanced) {
    try {
      return { data: JSON.parse(balanced), repaired: false };
    } catch {
      /* fall through */
    }
    try {
      return { data: JSON.parse(jsonrepair(balanced)), repaired: true };
    } catch {
      /* fall through */
    }
  }
  const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  const body = end > start ? t.slice(start, end + 1) : t.slice(start);
  try {
    return { data: JSON.parse(body), repaired: false };
  } catch {
    /* fall through */
  }
  try {
    return { data: JSON.parse(jsonrepair(body)), repaired: true };
  } catch {
    /* fall through */
  }
  try {
    // Probably cut off mid-way: close whatever is open.
    return { data: JSON.parse(jsonrepair(t.slice(start))), repaired: true, truncated: true };
  } catch (e) {
    throw new Error(
      balanced
        ? `The JSON in the answer is broken (${e.message}). Click Retry, or ask the AI to resend it inside one \`\`\`json code block.`
        : `Could not read the JSON in the answer (${e.message}). It looks cut off — use "Continue".`
    );
  }
}

const str = (v) => (v === undefined || v === null ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.join('\n') : String(v));
const arr = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);

// ---------- notes / quick sheet ----------
const BLOCK_TYPES = new Set(['text', 'points', 'table', 'trick', 'alert', 'example', 'analogy', 'formula', 'steps', 'mistake', 'diagram', 'keyterms', 'recall']);

function normalizeBlock(b) {
  if (typeof b === 'string') return { type: 'text', text: b };
  if (!b || typeof b !== 'object') return null;
  let type = String(b.type || '').toLowerCase().replace(/[^a-z]/g, '');
  const alias = { bullets: 'points', list: 'points', tip: 'trick', mnemonic: 'trick', examalert: 'alert', warning: 'alert', note: 'text', paragraph: 'text', code: 'diagram', qa: 'recall', terms: 'keyterms', glossary: 'keyterms' };
  type = alias[type] || type;
  if (!BLOCK_TYPES.has(type)) type = b.items ? 'points' : 'text';
  const out = { type };
  switch (type) {
    case 'points':
    case 'steps':
      out.title = str(b.title);
      out.items = arr(b.items || b.points).map(str).filter(Boolean);
      break;
    case 'table': {
      out.title = str(b.title);
      out.columns = arr(b.columns || b.headers).map(str);
      out.rows = arr(b.rows).map((r) => (Array.isArray(r) ? r.map(str) : typeof r === 'object' ? Object.values(r).map(str) : [str(r)]));
      const n = Math.max(out.columns.length, ...out.rows.map((r) => r.length), 1);
      out.rows = out.rows.map((r) => [...r, ...Array(Math.max(0, n - r.length)).fill('')]);
      break;
    }
    case 'formula':
      out.label = str(b.label || b.title);
      out.latex = str(b.latex || b.formula || b.expr).replace(/^\$+|\$+$/g, '');
      out.note = str(b.note || b.text);
      break;
    case 'keyterms':
      out.items = arr(b.items).map((x) => ({ term: str(x.term || x.name || x[0]), meaning: str(x.meaning || x.definition || x[1]) }));
      break;
    case 'recall':
      out.items = arr(b.items).map((x) => ({ q: str(x.q || x.question), a: str(x.a || x.answer) }));
      break;
    case 'example':
    case 'diagram':
      out.title = str(b.title);
      out.text = str(b.text || b.content);
      break;
    default:
      out.text = str(b.text || b.content || b.items);
  }
  return out;
}

export function normalizeDoc(d) {
  const doc = d?.doc || d || {};
  return {
    title: str(doc.title) || 'Notes',
    subtitle: str(doc.subtitle),
    tags: arr(doc.tags).map(str).slice(0, 6),
    intro: str(doc.intro || doc.summary),
    sections: arr(doc.sections).map((s, i) => ({
      heading: str(s.heading || s.title) || `Section ${i + 1}`,
      icon: str(s.icon) || 'book',
      blocks: arr(s.blocks || s.content).map(normalizeBlock).filter(Boolean),
    })),
    lastMinute: arr(doc.lastMinute || doc.last_minute || doc.revision).map(str).filter(Boolean),
  };
}

// ---------- questions ----------
const LETTERS = ['a', 'b', 'c', 'd', 'e'];

function stripOptionPrefix(o) {
  return str(o).replace(/^\s*(\(?[A-Da-d1-4]\)|[A-Da-d1-4][.)]|\([A-Da-d1-4]\)|option\s+[A-Da-d][:.)]?)\s+/i, '');
}

function normDifficulty(d) {
  const k = str(d).toLowerCase().replace(/[\s_]+/g, '-');
  if (DIFF_BY_ID[k]) return k;
  if (k.includes('very')) return 'very-hard';
  if (k.includes('hard') || k.includes('difficult')) return 'hard';
  if (k.includes('easy')) return 'easy';
  return 'medium';
}

function normFormat(f) {
  const k = str(f).toLowerCase().replace(/[\s_/]+/g, '-');
  if (FORMAT_BY_ID[k]) return k;
  if (k.includes('assert')) return 'assertion-reason';
  if (k.includes('match')) return 'match';
  if (k.includes('multi') || k.includes('multiple-statement')) return 'multi-statement';
  if (k.includes('statement')) return 'statement';
  if (k.includes('numer') || k.includes('calc')) return 'numerical';
  if (k.includes('not') || k.includes('except') || k.includes('incorrect')) return 'not-except';
  if (k.includes('seq') || k.includes('arrange') || k.includes('chrono')) return 'sequence';
  return 'direct';
}

export function normalizeQuestion(q) {
  if (!q || typeof q !== 'object') return null;
  let options = q.options || q.choices || [];
  if (!Array.isArray(options) && typeof options === 'object') options = Object.values(options);
  options = options.map(stripOptionPrefix);
  let answer = q.answer ?? q.correct ?? q.correctIndex ?? q.answerIndex;
  if (typeof answer === 'string') {
    const a = answer.trim();
    const letter = a.match(/^\(?([A-Da-d])\)?(?:[.):\s]|$)/);
    if (letter) answer = LETTERS.indexOf(letter[1].toLowerCase());
    else if (/^\d$/.test(a)) answer = Number(a) >= 1 && Number(a) <= options.length && !options.includes(a) ? Number(a) - 1 : Number(a);
    else answer = options.findIndex((o) => o.trim().toLowerCase() === stripOptionPrefix(a).trim().toLowerCase());
  }
  if (typeof answer !== 'number' || answer < 0 || answer >= options.length) answer = 0;
  const out = {
    q: str(q.q || q.question || q.stem),
    options,
    answer,
    explanation: str(q.explanation || q.solution || q.reason_answer),
    difficulty: normDifficulty(q.difficulty),
    format: normFormat(q.format || q.type),
    topic: str(q.topic),
    trap: str(q.trap),
    source: str(q.source || q.year),
  };
  if (q.statements) out.statements = arr(q.statements).map(str);
  if (q.assertion) {
    out.assertion = str(q.assertion);
    out.reason = str(q.reason);
  }
  if (q.listI || q.list1) {
    out.listI = arr(q.listI || q.list1).map(str);
    out.listII = arr(q.listII || q.list2).map(str);
  }
  if (!out.q || out.options.length < 2) return null;
  return out;
}

export function normalizeQuestions(d) {
  const list = Array.isArray(d) ? d : d?.questions || d?.mcqs || d?.items || [];
  return { title: str(d?.title), questions: list.map(normalizeQuestion).filter(Boolean) };
}

export function normalizeProblems(d) {
  const list = Array.isArray(d) ? d : d?.problems || d?.questions || [];
  return {
    title: str(d?.title),
    problems: list
      .map((p) => ({
        q: str(p.q || p.question),
        given: arr(p.given).map(str),
        steps: arr(p.steps || p.solution).map(str),
        answer: str(p.answer),
        shortcut: str(p.shortcut || p.trick),
        concept: str(p.concept),
        difficulty: normDifficulty(p.difficulty),
      }))
      .filter((p) => p.q),
  };
}

export function normalizeCases(d) {
  const list = Array.isArray(d) ? d : d?.cases || [];
  return {
    title: str(d?.title),
    cases: list
      .map((c) => ({
        title: str(c.title),
        scenario: str(c.scenario || c.case),
        questions: arr(c.questions).map(normalizeQuestion).filter(Boolean),
      }))
      .filter((c) => c.scenario),
  };
}

export function normalizeFor(kind, data) {
  if (kind === 'doc') return normalizeDoc(data);
  if (kind === 'questions') return normalizeQuestions(data);
  if (kind === 'problems') return normalizeProblems(data);
  if (kind === 'cases') return normalizeCases(data);
  if (kind === 'formulas') return normalizeFormulas(data);
  return data;
}

const unDollar = (s) => str(s).trim().replace(/^\$+|\$+$/g, '').trim();

export function normalizeFormulas(d) {
  const list = Array.isArray(d?.formulas) ? d.formulas : [];
  const formulas = list
    .map((f) => {
      if (!f || typeof f !== 'object') return null;
      const ex = f.example && typeof f.example === 'object' ? f.example : null;
      return {
        name: str(f.name || f.title),
        latex: unDollar(f.latex || f.formula),
        symbols: arr(f.symbols)
          .map((s) => (typeof s === 'string' ? { symbol: s, meaning: '', unit: '' } : { symbol: unDollar(s?.symbol), meaning: str(s?.meaning), unit: str(s?.unit) }))
          .filter((s) => s.symbol),
        when: str(f.when || f.use),
        derivation: arr(f.derivation).map(str).filter(Boolean),
        forms: arr(f.forms).map(unDollar).filter(Boolean),
        example: ex ? { q: str(ex.q || ex.question), steps: arr(ex.steps).map(str), answer: str(ex.answer) } : null,
        trap: str(f.trap),
        topic: str(f.topic),
      };
    })
    .filter((f) => f && f.latex);
  return { title: str(d?.title), formulas, questions: normalizeQuestions({ questions: d?.questions || [] }).questions };
}

export function isEmptyResult(kind, d) {
  if (kind === 'formulas') return !d.formulas.length && !d.questions.length;
  if (kind === 'doc') return !d.sections.length;
  if (kind === 'questions') return !d.questions.length;
  if (kind === 'problems') return !d.problems.length;
  if (kind === 'cases') return !d.cases.length;
  return false;
}
