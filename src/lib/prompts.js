// Prompt builder. Every generation asks for strict JSON in a fixed schema so
// the app can render it in the same colourful quick-sheet format, no matter
// which AI chat (ChatGPT, Claude, Gemini, DeepSeek, Copilot, Perplexity; browser or copy-paste) produced it.
import { FORMAT_BY_ID, DIFF_BY_ID } from '@/lib/constants.js';
import { describeScope } from '@/lib/syllabus.js';

export const ICONS = [
  'book', 'layers', 'network', 'cpu', 'radio', 'wifi', 'signal', 'antenna', 'satellite', 'zap', 'battery', 'circuit',
  'calculator', 'sigma', 'atom', 'flask', 'shield', 'lock', 'globe', 'map', 'landmark', 'scale', 'users', 'brain',
  'clock', 'calendar', 'lightbulb', 'target', 'database', 'server', 'code', 'gauge', 'cable', 'alert', 'star', 'puzzle',
];

const LANGUAGE_RULES = {
  english:
    'LANGUAGE: Write every text value in clear, simple English that an average aspirant understands. Short sentences.',
  hindi:
    'LANGUAGE: Write every text value in pure, standard Hindi using Devanagari script (शुद्ध हिंदी). Use simple Hindi as in NCERT / state-board books. ' +
    'For technical terms, write the Hindi term followed by the English term in brackets at first use, e.g. "प्रोटोकॉल (Protocol)", "आवृत्ति (Frequency)". ' +
    'Abbreviations (TCP, IP, AM, FM, CPU) stay in English. Numbers, units and formulas stay in standard notation.',
  hinglish:
    'LANGUAGE: Write every text value in Hinglish — Hindi written in Roman (English) script, mixed naturally with English technical terms, exactly the way Indian students and coaching teachers speak. ' +
    'Example style: "Router ka main kaam hai packets ko sahi destination tak forward karna, iske liye wo IP address dekhta hai." ' +
    'Do NOT use Devanagari script. Keep technical terms in English.',
};

const MODE_RULES = {
  scratch:
    'MODE — TOPIC FROM SCRATCH: Assume the student has zero background. Start with "what is it and why does it exist", build intuition with an everyday analogy, then define terms precisely, then explain how it works step by step, then connect it to what the exam asks. Every concept must have at least one concrete example. ' +
    'If several topics are in scope, teach EVERY one of them this way, one after another in the given order (its own sections each), then add how they connect.',
  chapter:
    'MODE — CHAPTER-WISE: Cover EVERY topic listed for the chapter, in syllabus order, one section per topic (merge tiny ones). Explain each with an example and finish each section with the exam-relevant fact or trap.',
  revision:
    'MODE — CHAPTER REVISION: The student has studied this once. Be condensed and high-yield: numbers, tables, comparisons, mnemonics, traps and last-minute facts. No long paragraphs.',
  multi:
    'MODE — MULTI-CHAPTER REVISION: Revise all the chapters together. Group by chapter, but add cross-chapter comparison tables and links ("X in chapter A vs Y in chapter B"). High-yield only.',
};

const DEPTH_RULES = {
  quick: 'DEPTH — QUICK: about 1–2 printed pages. 4–8 sections. Only the core ideas, key facts, one example per idea, tricks and alerts.',
  deep: 'DEPTH — DEEP: complete coverage. 8–14 sections. Explain every idea fully with examples, tables, a diagram where useful, common mistakes and a few recall questions.',
  'very-deep':
    'DEPTH — VERY VERY DEEP: exhaustive, topper level, textbook + coaching notes in one. 12–20 sections, 6–12 blocks each. Do NOT summarise or skip.\n' +
    'For EVERY concept apply the checklist below.',
};

// What "very very deep" means, concept by concept.
const DEEP_CHECKLIST = `DEPTH CHECKLIST — for EVERY concept include (where it applies):
1. Definition in exam language + the intuition behind it (an "analogy" block from daily life).
2. How it works, step by step ("steps" block); an ASCII "diagram" for any structure, flow, circuit, layer or block diagram.
3. EVERY formula as a "formula" block: put the meaning AND SI unit of each symbol in "note", plus when to use it; a short derivation ("steps") when examiners ask it.
4. At least two worked "example" blocks, easy → hard; numericals solved fully with units.
5. "table" blocks for types, classifications, comparisons, values, ranges, standards, frequencies, ports, years.
6. Field / on-the-job applications for the post this exam recruits for.
7. Exceptions, edge cases, limitations, advantages vs disadvantages.
8. Standards, values, inventors, years and latest developments that examiners quote.
9. "mistake" blocks (common errors) and "alert" blocks starting with "PYQ angle:" (how examiners twist it).
10. A "trick" block (mnemonic / shortcut) and a "recall" block with 3–5 self-test Q&As.`;

const DIFF_RULES = {
  easy: 'easy = direct recall of one fact or definition',
  medium: 'medium = understanding/application, two-step thinking',
  hard: 'hard = combines concepts, close distractors, statement-type traps',
  'very-hard': 'very-hard = topper level: exceptions, multi-step numericals, subtle wording traps; at most one in five students gets it right',
};

const SECTION_SCHEMA = `{
      "heading": string,
      "icon": one of ${JSON.stringify(ICONS)},
      "blocks": [ BLOCK, ... ]      // 2–12 blocks per section, mix the types
    }`;

const BLOCKS = `BLOCK is exactly one of:
  {"type":"text","text":string}
  {"type":"points","items":string[]}
  {"type":"table","title":string,"columns":string[],"rows":string[][]}   // every row has columns.length cells
  {"type":"trick","text":string}                    // mnemonic / memory trick / shortcut
  {"type":"alert","text":string}                    // EXAM ALERT: frequently asked fact or a trap
  {"type":"example","title":string,"text":string}   // worked or real-life example
  {"type":"analogy","text":string}                  // everyday analogy
  {"type":"formula","label":string,"latex":string,"note":string}   // latex WITHOUT $ delimiters
  {"type":"steps","title":string,"items":string[]}  // process / procedure / algorithm
  {"type":"mistake","text":string}                  // common mistake students make
  {"type":"diagram","title":string,"text":string}   // ASCII diagram (use \\n for new lines)
  {"type":"keyterms","items":[{"term":string,"meaning":string}]}
  {"type":"recall","items":[{"q":string,"a":string}]}   // quick self-test questions`;

const DOC_SCHEMA = `{
  "title": string,                  // e.g. "Chapter 7 — Computer Networks"
  "subtitle": string,               // e.g. "Wireless PSI 2026 | Quick Revision Notes"
  "tags": string[],                 // 3–5 short chips, e.g. ["Numbers","Tricks","Traps","Last-minute facts"]
  "intro": string,                  // 2–4 sentence overview
  "sections": [
    ${SECTION_SCHEMA}
  ],
  "lastMinute": string[]            // 6–15 one-line must-remember facts for the exam hall
}
${BLOCKS}`;

// One part of a part-by-part deep dive.
const PART_SCHEMA = `{
  "sections": [
    ${SECTION_SCHEMA}
  ],
  "lastMinute": string[]            // 3–8 one-line must-remember facts from THIS part
}
${BLOCKS}`;

const OUTLINE_SCHEMA = `{
  "title": string,
  "subtitle": string,
  "tags": string[],                 // 3–5 chips
  "intro": string,                  // 3–5 sentences: what this covers and why it matters in the exam
  "parts": [
    {
      "heading": string,
      "icon": one of ${JSON.stringify(ICONS)},
      "cover": string[]             // 5–12 exact points this part must explain (concepts, formulas, derivations, comparisons, values, applications, PYQ angles)
    }
  ]
}`;

const QUESTION_FIELDS = `{
      "q": string,                       // the question stem / lead-in (use \\n for new lines)
      "statements": string[],            // ONLY for statement / multi-statement formats
      "assertion": string, "reason": string,   // ONLY for assertion-reason format
      "listI": string[], "listII": string[],   // ONLY for match format (label items A,B,C,D and 1,2,3,4 inside the strings)
      "options": [string, string, string, string],   // exactly 4, no "A)" prefixes
      "answer": 0 | 1 | 2 | 3,           // index of the correct option
      "explanation": string,             // why the answer is right AND why each other option is wrong
      "difficulty": "easy" | "medium" | "hard" | "very-hard",
      "format": one of ${JSON.stringify(Object.keys(FORMAT_BY_ID))},
      "topic": string,                   // the syllabus topic it tests
      "trap": string,                    // the trap / common error it targets ("" if none)
      "source": string                   // PYQs: exam + year, e.g. "GPSC 2019"; otherwise ""
    }`;

const QUESTIONS_SCHEMA = `{
  "title": string,
  "questions": [
    ${QUESTION_FIELDS}
  ]
}`;

const PROBLEMS_SCHEMA = `{
  "title": string,
  "problems": [
    {
      "q": string,
      "given": string[],          // given data with units
      "steps": string[],          // full step-by-step solution; use $...$ for inline LaTeX
      "answer": string,           // final answer with unit
      "shortcut": string,         // exam shortcut / trick if any, else ""
      "concept": string,          // concept/formula used
      "difficulty": "easy" | "medium" | "hard" | "very-hard"
    }
  ]
}`;

const CASES_SCHEMA = `{
  "title": string,
  "cases": [
    {
      "title": string,
      "scenario": string,         // realistic 6–12 sentence scenario from the job/field this exam recruits for
      "questions": [ ${QUESTION_FIELDS} ]   // 3–5 questions per case
    }
  ]
}`;

const FORMULAS_SCHEMA = `{
  "title": string,
  "formulas": [
    {
      "name": string,                    // e.g. "Ohm's law", "Free-space path loss"
      "latex": string,                   // the formula, LaTeX WITHOUT $ delimiters
      "symbols": [{"symbol": string /* LaTeX */, "meaning": string, "unit": string /* SI unit, "" if none */}],
      "when": string,                    // when / under which conditions to use it
      "derivation": string[],            // short derivation steps ($...$ allowed); [] if examiners never ask it
      "forms": string[],                 // rearranged / special-case forms, LaTeX without $
      "example": {"q": string, "steps": string[], "answer": string},   // one fully worked numerical
      "trap": string,                    // the mistake students make with it
      "topic": string
    }
  ],
  "questions": [
    ${QUESTION_FIELDS}
  ]
}`;

function common(language) {
  return [
    LANGUAGE_RULES[language] || LANGUAGE_RULES.english,
    'JSON keys and enum values always stay in English exactly as in the schema; only the text values follow the language rule.',
    'Inside text values you may use **bold** for key words and $...$ for inline math (LaTeX).',
    'Be factually precise: values, units, standards, years and definitions must be correct. If something is uncertain, leave it out rather than guess.',
  ].join('\n');
}

function systemPrompt(course) {
  return [
    `You are a top Indian competitive-exam educator and paper setter${course?.exam ? ` for "${course.exam}"` : ''}.`,
    'You write crisp, exam-focused study material and questions with perfect factual accuracy, the way the best coaching institutes do.',
    'You ALWAYS reply with a single valid JSON object that matches the schema you are given. No markdown fences, no commentary before or after the JSON.',
  ].join(' ');
}

function contextBlock(course, scope, sources) {
  const parts = [];
  parts.push(`COURSE: ${course.name}${course.exam && course.exam !== course.name ? ` (exam: ${course.exam})` : ''}`);
  if (course.pattern) parts.push(`EXAM PATTERN: ${course.pattern}`);
  parts.push(`SCOPE:\n${describeScope(course, scope)}`);
  if (sources?.trim()) {
    parts.push(
      `SOURCE MATERIAL (from the student's data lake — official notes, extracted PYQ papers or web pages; prefer facts from here and stay consistent with it):\n"""\n${sources.trim().slice(0, 40000)}\n"""`
    );
  }
  return parts.join('\n\n');
}

// Questions that a topper-level paper setter would write — used for "hard" and big banks.
const TOPPER_RULES = `QUALITY RULES (non-negotiable — this bank must prepare a student for the toughest paper):
- Test understanding and application, not trivia. Facts are fine only if examiners really ask them.
- Exactly ONE option is correct; the other three are plausible: common misconceptions, swapped values/units, a true statement that does not answer the question, the answer to a slightly different question.
- Mix question styles: multi-concept questions, numericals with unit conversions and a formula step, statement-based items with one subtly wrong word, assertion–reason where both are true but R does not explain A, "which is NOT", match-the-following, sequence/order, data/table interpretation, real-world application cases.
- Numericals: realistic values; solve them yourself first; distractors = results of the typical mistakes.
- "explanation": state the concept/formula used, the working (for numericals), why the correct option is right AND why each wrong option is wrong, plus a one-line shortcut or memory hook when one exists.
- Every value, unit, standard, year and definition must be correct and current. No ambiguous wording, no "all of the above"/"none of the above".`;

function difficultyLine(difficulty, count, mix) {
  if (mix) {
    const keys = ['easy', 'medium', 'hard', 'very-hard'];
    const n = keys.map((k) => Math.round(count * (mix[k] || 0)));
    n[3] += count - n.reduce((a, b) => a + b, 0);
    return `DIFFICULTY MIX: ${keys.map((k, i) => `${Math.max(n[i], 0)} ${k}`).join(', ')}. (${Object.values(DIFF_RULES).join('; ')})`;
  }
  if (!difficulty || difficulty === 'mixed') {
    const e = Math.round(count * 0.2);
    const m = Math.round(count * 0.35);
    const h = Math.round(count * 0.3);
    const v = Math.max(count - e - m - h, 0);
    return `DIFFICULTY MIX: ${e} easy, ${m} medium, ${h} hard, ${v} very-hard. (${Object.values(DIFF_RULES).join('; ')})`;
  }
  return `DIFFICULTY: all ${count} questions "${difficulty}" — ${DIFF_RULES[difficulty]}.`;
}

function formatLine(formats) {
  const list = formats?.length ? formats : ['direct', 'statement', 'multi-statement', 'assertion-reason', 'match', 'not-except', 'numerical'];
  return `FORMATS: spread the questions across these formats: ${list.map((f) => `${f} (${FORMAT_BY_ID[f]?.label || f})`).join(', ')}. Numerical format only where the topic has calculations.`;
}

/**
 * Build the generation request.
 * opts: { course, scope, mode, type, depth, difficulty, count, formats, language, extra, sources, web,
 *         mix?, quality?: 'topper', avoid?: string[] (stems already in the bank), batchNote? }
 */
export function buildPrompt(opts) {
  const { course, scope, mode, type, depth = 'deep', difficulty = 'mixed', count = 15, formats, language, extra, sources, web, mix, quality, avoid, batchNote } = opts;
  const lines = [contextBlock(course, scope, sources), MODE_RULES[mode] || MODE_RULES.chapter];
  let schema;
  let maxTokens = 16000;

  switch (type) {
    case 'notes':
      lines.push(DEPTH_RULES[depth] || DEPTH_RULES.deep);
      if (depth === 'very-deep') lines.push(DEEP_CHECKLIST);
      lines.push(
        'TASK: Write concept notes for the scope above. Teach so that a student can answer any exam question on it. ' +
          'Use tables for comparisons, classifications and values; put at least one example (worked or real-life) for every important concept; ' +
          'add "trick" blocks for mnemonics and "alert" blocks for facts examiners love to ask; add "mistake" blocks for common errors.'
      );
      schema = DOC_SCHEMA;
      maxTokens = depth === 'very-deep' ? 32000 : depth === 'deep' ? 20000 : 10000;
      break;
    case 'quicksheet':
      lines.push(
        'TASK: Make a ONE-GLANCE QUICK SHEET (short notes for last-minute revision), like a printed coaching "quick revision notes" sheet: ' +
          'subtitle should mention "Quick Revision Notes"; tags like "Numbers", "Tricks", "Traps", "Last-minute facts". ' +
          'Mostly tables (with 3–4 columns), each section followed by a "trick" and/or "alert" block. Keep text blocks to one line. ' +
          'Include every number, value, range, port, unit, formula and classification the exam can ask. 6–12 sections.'
      );
      schema = DOC_SCHEMA;
      maxTokens = 14000;
      break;
    case 'mcq':
    case 'hard':
    case 'pyq': {
      const n = Number(count) || 15;
      if (type === 'mcq') {
        lines.push(`TASK: Write ${n} high-quality exam-standard MCQs for the scope above.`);
        lines.push(difficultyLine(difficulty, n, mix));
      } else if (type === 'hard') {
        lines.push(
          `TASK: Write ${n} HARD and TRICKY MCQs that separate toppers from the rest: exceptions, closely similar options, "which is NOT", reversed statements, multi-step numericals. Every question must state its "trap".`
        );
        lines.push(difficultyLine(difficulty === 'mixed' ? 'very-hard' : difficulty, n, mix));
      } else {
        lines.push(
          `TASK: Give ${n} previous-year questions (PYQs) on the scope above from ${course.exam || course.name} and from similar-level exams ` +
            '(state PSC, police/technical recruitment, SSC, RRB, UGC-NET etc. as relevant). Reproduce the question and options as asked. ' +
            'Set "source" to the exam and year. HONESTY RULE: if you are not sure a question really appeared in a past paper, set source to "PYQ-pattern (not verified)" — never invent an exam name or year.'
        );
        lines.push(difficultyLine(difficulty, n));
      }
      lines.push(formatLine(formats));
      lines.push('Make distractors plausible. Vary which option is correct (roughly equal A/B/C/D). No "all of the above" unless the exam uses it.');
      if (quality === 'topper' || type === 'hard') lines.push(TOPPER_RULES);
      if (batchNote) lines.push(batchNote);
      if (avoid?.length) {
        lines.push(
          `ALREADY IN THE QUESTION BANK — do NOT repeat, rephrase or test the exact same fact as any of these:\n${avoid
            .slice(-60)
            .map((s, i) => `${i + 1}. ${String(s).replace(/\s+/g, ' ').slice(0, 100)}`)
            .join('\n')}`
        );
      }
      schema = QUESTIONS_SCHEMA;
      maxTokens = Math.min(4000 + n * 650, 32000);
      break;
    }
    case 'problems': {
      const n = Number(count) || 10;
      lines.push(
        `TASK: Write ${n} numerical / problem-solving questions with complete step-by-step solutions, ordered easy → very hard. Show every formula and unit conversion. Add an exam shortcut where one exists.`
      );
      if (difficulty && difficulty !== 'mixed') lines.push(`DIFFICULTY: ${difficulty} — ${DIFF_RULES[difficulty]}.`);
      schema = PROBLEMS_SCHEMA;
      maxTokens = Math.min(4000 + n * 900, 32000);
      break;
    }
    case 'formulas': {
      const n = Number(count) || 15;
      lines.push(
        'TASK: Build a COMPLETE FORMULA SHEET for the scope: every formula, law, relation, constant and standard value the exam can use (all of them, typically 8–30). ' +
          'For each: the LaTeX, the meaning and SI unit of every symbol, when/conditions to use it, a short derivation where examiners ask for it, rearranged and special-case forms, one fully worked numerical, and the common trap.'
      );
      lines.push(
        `Then write ${n} FORMULA-BASED MCQs: numericals with realistic values (including unit conversions), "which formula/relation applies", unit & dimension checks, proportionality ("if X doubles, Y becomes…"), graph/relationship reasoning and formula-derived facts. ` +
          'Use format "numerical" for calculations. The explanation must show the complete working with units.'
      );
      lines.push(difficultyLine(difficulty, n, mix));
      lines.push(TOPPER_RULES);
      schema = FORMULAS_SCHEMA;
      maxTokens = Math.min(8000 + n * 700, 32000);
      break;
    }
    case 'cases': {
      const n = Number(count) || 3;
      lines.push(
        `TASK: Write ${n} case studies: realistic on-the-job situations for the post this exam recruits for, which need the concepts in scope to solve. Each case has 3–5 MCQs that test applying the concept to the case.`
      );
      schema = CASES_SCHEMA;
      maxTokens = Math.min(5000 + n * 2500, 32000);
      break;
    }
    default:
      throw new Error(`Unknown content type: ${type}`);
  }

  if (web) lines.push('RESEARCH: Use web search to verify facts and, for PYQs, to find genuine past-paper questions. Do not put URLs in the JSON.');
  if (extra?.trim()) lines.push(`EXTRA INSTRUCTIONS FROM THE STUDENT: ${extra.trim()}`);
  lines.push(common(language));
  lines.push(`OUTPUT: Reply with ONLY one JSON object matching this schema:\n${schema}`);

  return { system: systemPrompt(course), prompt: lines.join('\n\n'), maxTokens };
}

/** existing = the course's current structure as text (outlineText): new syllabus is merged into it. */
export function buildSyllabusPrompt({ name, exam, syllabusText, hasAttachment, existing }) {
  const prompt = [
    `COURSE: ${name}${exam ? ` (exam: ${exam})` : ''}`,
    hasAttachment
      ? 'The official syllabus is attached as a PDF. Read all of it (it may be in Gujarati, Hindi or English).'
      : `OFFICIAL SYLLABUS TEXT:\n"""\n${(syllabusText || '').slice(0, 60000)}\n"""`,
    existing &&
      `THIS COURSE ALREADY HAS THIS STRUCTURE (it will be merged with your answer):\n"""\n${existing}\n"""\n` +
        'Wherever the syllabus covers the same unit, chapter or topic, use EXACTLY the same name as above (copy it), so it can be matched. ' +
        'Give the COMPLETE structure of the syllabus (items that already exist AND new ones), in the official order. Do not drop anything that is in the syllabus.',
    'TASK: Convert the syllabus into a clean study structure: units → chapters → topics.',
    '- units = papers / parts / subjects (e.g. "Electronics", "Computer Networks", "General Knowledge"). If the syllabus has only one subject, still use 1+ units.',
    '- chapters = chapter-level headings under each unit (aim for 3–15 per unit). Split very long units sensibly.',
    '- topics = the individual items to study (split comma-separated lists into separate topics). Keep the official order. Do not invent topics that are not in the syllabus, but you may split vague items into their standard sub-topics.',
    '- Write names in English (translate from Gujarati/Hindi if needed; keep standard abbreviations).',
    '- "pattern": one line about exam pattern / marks / negative marking if the syllabus mentions it, else "".',
    'OUTPUT: Reply with ONLY one JSON object:\n{"exam": string, "pattern": string, "units": [{"name": string, "chapters": [{"name": string, "topics": [string]}]}]}',
  ]
    .filter(Boolean)
    .join('\n\n');
  return {
    system:
      'You are an expert at reading Indian competitive-exam syllabi and turning them into structured study plans. You always reply with a single valid JSON object and nothing else.',
    prompt,
    maxTokens: 16000,
  };
}

export function schemaFor(type) {
  if (type === 'notes' || type === 'quicksheet') return DOC_SCHEMA;
  if (type === 'problems') return PROBLEMS_SCHEMA;
  if (type === 'cases') return CASES_SCHEMA;
  if (type === 'formulas') return FORMULAS_SCHEMA;
  return QUESTIONS_SCHEMA;
}

// ---------------------------------------------------------------- deep dive (part by part)
// One chat reply is too short for really deep notes on a whole chapter. So: first an
// outline, then every part is written as its own full reply, then they are joined.

export function buildOutlinePrompt({ course, scope, mode, language, extra, sources, web }) {
  const lines = [
    contextBlock(course, scope, sources),
    MODE_RULES[mode] || MODE_RULES.chapter,
    'TASK: Plan VERY VERY DEEP, topper-level notes for the scope above. Do not write the notes yet — only the plan. ' +
      'Split the whole scope into 6–16 parts in teaching order (fundamentals first). Each part is one subtopic big enough for a long, detailed answer of its own. ' +
      'Together the parts must cover EVERY topic in scope and everything examiners ask about it: definitions, working, formulas and derivations, numericals, types and comparisons, standards and values, applications, exceptions, latest developments and PYQ angles. ' +
      'In "cover" list the exact points each part must explain.',
  ];
  if (web) lines.push('RESEARCH: Use web search to check what recent papers of this exam ask on these topics.');
  if (extra?.trim()) lines.push(`EXTRA INSTRUCTIONS FROM THE STUDENT: ${extra.trim()}`);
  lines.push(common(language));
  lines.push(`OUTPUT: Reply with ONLY one JSON object matching this schema:\n${OUTLINE_SCHEMA}`);
  return { system: systemPrompt(course), prompt: lines.join('\n\n') };
}

export function buildPartPrompt({ course, scope, outline, index, language, extra, sources, web }) {
  const part = outline.parts[index];
  const lines = [
    contextBlock(course, scope, sources),
    `You are writing VERY VERY DEEP notes titled "${outline.title}" part by part.\nFULL PLAN (for context — write ONLY part ${index + 1}):\n${outline.parts
      .map((p, i) => `${i + 1}. ${p.heading}${i === index ? '   ← THIS PART' : ''}`)
      .join('\n')}`,
    `TASK: Write PART ${index + 1} of ${outline.parts.length}: "${part.heading}". Explain ALL of these points completely, in this order:\n${part.cover
      .map((c) => `- ${c}`)
      .join('\n')}`,
    'Write 2–5 sections for this part (the first section heading is the part heading; the others are its sub-topics), each with 6–12 blocks. Do not repeat material that belongs to other parts of the plan. Do not summarise — this part should be as long and detailed as a full reply allows.',
    DEEP_CHECKLIST,
  ];
  if (web) lines.push('RESEARCH: Use web search to verify values, standards and recent developments. Do not put URLs in the JSON.');
  if (extra?.trim()) lines.push(`EXTRA INSTRUCTIONS FROM THE STUDENT: ${extra.trim()}`);
  lines.push(common(language));
  lines.push(`OUTPUT: Reply with ONLY one JSON object matching this schema:\n${PART_SCHEMA}`);
  return { system: systemPrompt(course), prompt: lines.join('\n\n') };
}

/**
 * "AI judge": one site reviews the answers several AIs gave for the same task
 * and writes the single best final version.
 * answers: [{ label, data }]
 */
export function buildJudgePrompt({ course, type, language, answers }) {
  const isDoc = type === 'notes' || type === 'quicksheet';
  const task = isDoc
    ? 'Merge them into ONE final document: keep the best structure, include every correct and exam-relevant fact any of them has, remove repetition, fix any factual error, keep the best examples, tables, tricks and exam alerts.'
    : 'Merge them into ONE final set: verify EVERY answer key yourself and correct wrong ones, fix explanations, drop duplicates and weak/ambiguous questions, keep the best questions from each, keep the difficulty spread.';
  const body = answers.map((a, i) => `=== ANSWER ${i + 1} (from ${a.label}) ===\n${JSON.stringify(a.data)}`).join('\n\n');
  const prompt = [
    `COURSE: ${course.name}${course.exam && course.exam !== course.name ? ` (exam: ${course.exam})` : ''}`,
    `Several AI assistants answered the same request. Their answers (JSON) are below.`,
    `TASK: You are the final reviewer. ${task}`,
    common(language),
    body,
    `OUTPUT: Reply with ONLY one JSON object matching this schema:\n${schemaFor(type)}`,
  ].join('\n\n');
  return { system: systemPrompt(course), prompt };
}

/**
 * Blind answer check: another AI solves the questions WITHOUT seeing the answer key.
 * questions: normalized MCQs
 */
export function buildVerifyPrompt({ course, questions }) {
  const L = ['A', 'B', 'C', 'D'];
  const body = questions
    .map((q, i) => {
      const parts = [`Q${i + 1}. ${q.q}`];
      if (q.statements?.length) parts.push(q.statements.map((s, j) => `   ${j + 1}. ${s}`).join('\n'));
      if (q.assertion) parts.push(`   Assertion (A): ${q.assertion}\n   Reason (R): ${q.reason}`);
      if (q.listI?.length) parts.push(`   List-I: ${q.listI.join(' | ')}\n   List-II: ${(q.listII || []).join(' | ')}`);
      parts.push(q.options.map((o, j) => `   ${L[j]}) ${o}`).join('\n'));
      return parts.join('\n');
    })
    .join('\n\n');
  const prompt = [
    `COURSE: ${course.name}${course.exam && course.exam !== course.name ? ` (exam: ${course.exam})` : ''}`,
    `TASK: You are checking a question paper before it is printed. Solve each of the ${questions.length} MCQs below yourself, carefully and independently (work numericals out). ` +
      'For each one give the correct option and say whether the question itself is sound. Report an issue when: a fact is wrong or outdated, more than one option is correct, no option is correct, or the wording is ambiguous.',
    body,
    `OUTPUT: Reply with ONLY one JSON object:\n{"checks":[{"n": number /* question number */, "answer": 0|1|2|3 /* A=0 … D=3 */, "sure": boolean, "issue": string /* "" when the question is fine */}]}\nInclude every question number from 1 to ${questions.length}.`,
  ].join('\n\n');
  return {
    system: 'You are a meticulous subject expert who checks competitive-exam question papers for errors. You always reply with a single valid JSON object and nothing else.',
    prompt,
  };
}

/** Single text block for pasting into a chat UI (manual mode). */
export function manualText({ system, prompt }) {
  return `${system}\n\n${prompt}\n\nIMPORTANT OUTPUT RULE: Put the complete JSON inside ONE \`\`\`json code block. No text before or after it, no second code block, straight double quotes only, no comments, no trailing commas.`;
}

export const QUESTION_TYPES = new Set(['mcq', 'pyq', 'hard', 'formulas']);
export { DIFF_BY_ID };
