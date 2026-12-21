export const LANGUAGES = [
  { id: 'english', label: 'Pure English', short: 'EN' },
  { id: 'hindi', label: 'शुद्ध हिंदी', short: 'हिं' },
  { id: 'hinglish', label: 'Hinglish', short: 'HiEn' },
];

// Study modes = how the material should be taught.
export const MODES = [
  { id: 'scratch', label: 'Topic from scratch', hint: 'Zero background → full understanding, analogies + examples', scope: 'topic' },
  { id: 'chapter', label: 'Chapter-wise', hint: 'Every topic of one chapter, systematically', scope: 'chapter' },
  { id: 'revision', label: 'Chapter revision', hint: 'Condensed: numbers, tricks, traps, last-minute facts', scope: 'chapter' },
  { id: 'multi', label: 'Multi-chapter revision', hint: 'Several chapters together with cross-links and comparisons', scope: 'multi' },
];

// Content types = what to produce.
export const TYPES = [
  { id: 'notes', label: 'Concepts & notes', short: 'Notes', icon: 'BookOpen', color: '#2563eb', kind: 'doc' },
  { id: 'quicksheet', label: 'Quick sheet (short notes)', short: 'Quick sheet', icon: 'Zap', color: '#d97706', kind: 'doc' },
  { id: 'mcq', label: 'MCQs', short: 'MCQs', icon: 'ListChecks', color: '#059669', kind: 'questions' },
  { id: 'pyq', label: 'PYQs (previous year)', short: 'PYQs', icon: 'Landmark', color: '#7c3aed', kind: 'questions' },
  { id: 'hard', label: 'Hard / tricky questions', short: 'Hard Qs', icon: 'Flame', color: '#dc2626', kind: 'questions' },
  { id: 'formulas', label: 'Formulas + formula questions', short: 'Formulas', icon: 'Sigma', color: '#4f46e5', kind: 'formulas' },
  { id: 'problems', label: 'Problems (numericals)', short: 'Problems', icon: 'Calculator', color: '#0891b2', kind: 'problems' },
  { id: 'cases', label: 'Case studies', short: 'Case studies', icon: 'Briefcase', color: '#be185d', kind: 'cases' },
  // Raw material in the data lake (extracted PDFs / web pages) used to ground generation.
  { id: 'source', label: 'Source material', short: 'Source', icon: 'database', color: '#475569', kind: 'source', hidden: true },
];
export const TYPE_BY_ID = Object.fromEntries(TYPES.map((t) => [t.id, t]));

export const DEPTHS = [
  { id: 'quick', label: 'Quick', hint: '1–2 pages, key ideas only' },
  { id: 'deep', label: 'Deep', hint: 'Full explanation, examples for every idea' },
  { id: 'very-deep', label: 'Very very deep', hint: 'Exhaustive: derivations, edge cases, traps' },
];

export const DIFFICULTIES = [
  { id: 'easy', label: 'Easy', color: '#16a34a' },
  { id: 'medium', label: 'Medium', color: '#2563eb' },
  { id: 'hard', label: 'Hard', color: '#d97706' },
  { id: 'very-hard', label: 'Very hard', color: '#dc2626' },
];
export const DIFF_BY_ID = Object.fromEntries(DIFFICULTIES.map((d) => [d.id, d]));

// Share of each difficulty in a big question bank.
export const DIFFICULTY_PROFILES = [
  { id: 'balanced', label: 'Balanced', hint: '20% easy · 35% medium · 30% hard · 15% very hard', mix: { easy: 0.2, medium: 0.35, hard: 0.3, 'very-hard': 0.15 } },
  { id: 'tough', label: 'Tough', hint: '5% easy · 25% medium · 40% hard · 30% very hard', mix: { easy: 0.05, medium: 0.25, hard: 0.4, 'very-hard': 0.3 } },
  { id: 'brutal', label: 'Topper / brutal', hint: '15% medium · 40% hard · 45% very hard', mix: { easy: 0, medium: 0.15, hard: 0.4, 'very-hard': 0.45 } },
];

export const FORMATS = [
  { id: 'direct', label: 'Direct MCQ' },
  { id: 'statement', label: 'Statement I & II' },
  { id: 'multi-statement', label: 'Multiple statements (choose correct combination)' },
  { id: 'assertion-reason', label: 'Assertion–Reason' },
  { id: 'match', label: 'Match List-I / List-II' },
  { id: 'sequence', label: 'Arrange / sequence / chronology' },
  { id: 'numerical', label: 'Numerical / calculation' },
  { id: 'not-except', label: 'NOT / EXCEPT / incorrect' },
  { id: 'data', label: 'Data / table / diagram based' },
];
export const FORMAT_BY_ID = Object.fromEntries(FORMATS.map((f) => [f.id, f]));

// AI chat websites driven in your own Chrome by the AI bridge extension (no API keys).
export const SITES = [
  { id: 'openai', label: 'ChatGPT', url: 'https://chatgpt.com/', hosts: ['chatgpt.com', 'chat.openai.com'], color: '#10a37f' },
  { id: 'anthropic', label: 'Claude', url: 'https://claude.ai/new', hosts: ['claude.ai'], color: '#d97757' },
  { id: 'gemini', label: 'Gemini', url: 'https://gemini.google.com/app', hosts: ['gemini.google.com'], color: '#4285f4' },
  { id: 'deepseek', label: 'DeepSeek', url: 'https://chat.deepseek.com/', hosts: ['chat.deepseek.com'], color: '#4d6bfe' },
  { id: 'copilot', label: 'Copilot', url: 'https://copilot.com/chat', hosts: ['copilot.com', 'copilot.microsoft.com'], color: '#0f6cbd' },
  { id: 'perplexity', label: 'Perplexity', url: 'https://www.perplexity.ai/', hosts: ['perplexity.ai', 'www.perplexity.ai'], color: '#1f7a8c' },
];
export const SITE_BY_ID = Object.fromEntries(SITES.map((s) => [s.id, s]));

export function siteForUrl(url) {
  try {
    const host = new URL(url).hostname;
    return SITES.find((s) => s.hosts.some((h) => host === h || host.endsWith('.' + h)))?.id || null;
  } catch {
    return null;
  }
}

// Header colours for tables, cycled like the printed quick sheets.
export const TABLE_COLORS = ['#25336b', '#4c3fb3', '#11734f', '#9a3b1f', '#3f6d12', '#0e6a7a', '#8a2a64'];
