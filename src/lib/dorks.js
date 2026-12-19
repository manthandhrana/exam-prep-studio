// Google "dork" queries (advanced search operators) that find real exam material:
// previous papers, MCQ sets, lecture notes and formula sheets — mostly PDFs from
// official (gov.in / nic.in) and academic (ac.in / edu / nptel) sites.
import { findChapter, findTopic } from '@/lib/syllabus.js';

const clean = (s) => String(s || '').replace(/["()]/g, '').replace(/\s+/g, ' ').trim();

export function buildDorks(course, scope = {}, type = 'notes') {
  const exam = clean(course.exam || course.name);
  const topics = (scope.topicIds || []).map((id) => findTopic(course, id)?.topic.name).filter(Boolean);
  const chapters = (scope.chapterIds || []).map((id) => findChapter(course, id)?.chapter.name).filter(Boolean);
  const subjects = (topics.length ? topics : chapters).map(clean).filter(Boolean).slice(0, 2);
  const main = subjects[0] || exam;
  const q = [];

  q.push(`"${exam}" previous year question paper filetype:pdf`);
  q.push(`"${exam}" question paper answer key site:gov.in OR site:nic.in`);
  for (const s of subjects) {
    if (type === 'pyq') q.push(`"${s}" previous year questions with answers filetype:pdf`);
    q.push(`"${s}" MCQ questions with answers and explanation filetype:pdf`);
  }
  if (type === 'notes' || type === 'quicksheet') {
    q.push(`"${main}" lecture notes filetype:pdf site:nptel.ac.in OR site:ac.in OR site:edu`);
    q.push(`intitle:"${main}" notes OR tutorial -youtube -quiz`);
  }
  if (type === 'formulas' || type === 'problems' || type === 'notes') q.push(`"${main}" formulas solved numerical problems filetype:pdf`);
  if (type === 'hard' || type === 'mcq') q.push(`"${main}" tricky OR difficult objective questions competitive exam -youtube`);
  if (type === 'cases') q.push(`"${main}" case study field application -youtube`);
  return [...new Set(q)].slice(0, 7);
}
