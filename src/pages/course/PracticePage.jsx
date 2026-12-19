// Practice runner. Route state:
//   { qids, title, mode: 'exam' | 'drill', minutes?, negative? }   start a session
//   { reviewAttemptId }                                            review a past attempt
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { Clock, Flag, ChevronLeft, ChevronRight, Send, RotateCcw, Trophy, ArrowLeft } from 'lucide-react';
import { useStore, addAttempt } from '@/lib/store.js';
import { collectQuestions } from '@/lib/bank.js';
import { QuestionStem, Options, Explanation, QuestionMeta } from '@/components/content/QuestionView.jsx';
import { Empty } from '@/components/ui/index.jsx';

function fmt(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function Results({ questions, answers, attempt, onRetry }) {
  const [filter, setFilter] = useState('all');
  const right = questions.filter((q) => answers[q.id] === q.answer).length;
  const wrong = questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== q.answer).length;
  const skipped = questions.length - right - wrong;
  const shown = questions.filter((q) => {
    const a = answers[q.id];
    if (filter === 'wrong') return a !== undefined && a !== q.answer;
    if (filter === 'skipped') return a === undefined;
    return true;
  });
  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-6 p-5">
        <Trophy size={36} className="text-gold" />
        <div>
          <div className="text-3xl font-extrabold text-slate-900">
            {attempt.score}
            <span className="text-lg text-slate-400">/{questions.length}</span>
          </div>
          <div className="text-sm text-slate-500">{attempt.title}</div>
        </div>
        <div className="flex gap-4 text-sm">
          <span className="text-emerald-700">
            <b>{right}</b> right
          </span>
          <span className="text-red-700">
            <b>{wrong}</b> wrong
          </span>
          <span className="text-slate-500">
            <b>{skipped}</b> left
          </span>
          {attempt.durationSec !== undefined && <span className="text-slate-500">{fmt(attempt.durationSec)} min</span>}
        </div>
        <div className="ml-auto flex gap-2">
          {onRetry && (
            <button className="btn" onClick={onRetry}>
              <RotateCcw size={14} /> Retake
            </button>
          )}
          <Link to="../tests" className="btn btn-primary">
            Mock tests
          </Link>
        </div>
      </div>
      <div className="flex gap-2">
        {['all', 'wrong', 'skipped'].map((f) => (
          <button key={f} className={`btn btn-sm ${filter === f ? 'btn-primary' : ''}`} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : f === 'wrong' ? `Wrong (${wrong})` : `Skipped (${skipped})`}
          </button>
        ))}
      </div>
      {shown.map((q) => (
        <div key={q.id} className="card space-y-3 p-4">
          <QuestionMeta q={q} index={questions.indexOf(q)} />
          <QuestionStem q={q} />
          <Options q={q} chosen={answers[q.id]} reveal />
          <Explanation q={q} />
        </div>
      ))}
    </div>
  );
}

export default function PracticePage() {
  const { course } = useOutletContext();
  const { state } = useLocation();
  const items = useStore((s) => s.items);
  const attempts = useStore((s) => s.attempts);
  const bank = useMemo(() => collectQuestions(course, items), [course, items]);
  const byId = useMemo(() => new Map(bank.map((q) => [q.id, q])), [bank]);

  const review = state?.reviewAttemptId ? attempts.find((a) => a.id === state.reviewAttemptId) : null;
  const qids = review ? review.answers.map((a) => a.qid) : state?.qids || [];
  const questions = useMemo(() => qids.map((id) => byId.get(id)).filter(Boolean), [qids, byId]);
  const mode = state?.mode || 'exam';
  const limitSec = (state?.minutes || 0) * 60;

  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState({});
  const [checked, setChecked] = useState({});
  const [elapsed, setElapsed] = useState(0);
  const [done, setDone] = useState(null);

  useEffect(() => {
    if (review || done) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [review, done]);

  useEffect(() => {
    if (limitSec && elapsed >= limitSec && !done && !review) submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsed]);

  if (review) {
    const ans = Object.fromEntries(review.answers.map((a) => [a.qid, a.chosen ?? undefined]));
    return (
      <div className="space-y-4">
        <Link to="../tests" className="btn btn-ghost btn-sm">
          <ArrowLeft size={14} /> Mock tests
        </Link>
        <Results questions={questions} answers={ans} attempt={review} />
      </div>
    );
  }

  if (!questions.length) {
    return (
      <Empty title="No questions to practise" action={<Link to="../tests" className="btn btn-primary">Go to mock tests</Link>}>
        Generate MCQs, PYQs or case studies first, then start a test from Mock tests or the Question bank.
      </Empty>
    );
  }

  function submit() {
    const neg = Number(state?.negative) || 0;
    let score = 0;
    const list = questions.map((q) => {
      const chosen = answers[q.id];
      const correct = chosen === q.answer;
      if (chosen !== undefined) score += correct ? 1 : -neg;
      return { qid: q.id, chosen: chosen ?? null, correct, unitIds: q.unitIds };
    });
    const attempt = addAttempt({
      courseId: course.id,
      title: state?.title || 'Practice',
      mode,
      negative: neg,
      answers: list.filter((a) => a.chosen !== null),
      total: questions.length,
      score: Math.round(score * 100) / 100,
      durationSec: elapsed,
    });
    // Keep unanswered ones for the review screen without counting them in readiness.
    setDone({ ...attempt, answers: list });
  }

  if (done) {
    return (
      <Results
        questions={questions}
        answers={answers}
        attempt={done}
        onRetry={() => {
          setAnswers({});
          setMarked({});
          setChecked({});
          setElapsed(0);
          setI(0);
          setDone(null);
        }}
      />
    );
  }

  const q = questions[i];
  const chosen = answers[q.id];
  const reveal = mode === 'drill' && checked[q.id];
  const answeredCount = Object.keys(answers).length;
  const remaining = limitSec ? Math.max(limitSec - elapsed, 0) : null;

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_16rem]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-bold text-slate-900">{state?.title || 'Practice'}</h1>
          <span className="chip">{mode === 'drill' ? 'Drill — instant answers' : 'Exam mode'}</span>
          <span className={`ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-sm font-bold ${remaining !== null && remaining < 60 ? 'bg-red-100 text-red-700' : 'bg-navy-900 text-white'}`}>
            <Clock size={14} /> {remaining !== null ? fmt(remaining) : fmt(elapsed)}
          </span>
        </div>
        <div className="card space-y-4 p-5">
          <QuestionMeta q={q} index={i} />
          <QuestionStem q={q} />
          <Options
            q={q}
            chosen={chosen}
            reveal={reveal}
            onChoose={reveal ? undefined : (o) => setAnswers((a) => ({ ...a, [q.id]: o }))}
          />
          {reveal && <Explanation q={q} />}
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)}>
              <ChevronLeft size={15} /> Prev
            </button>
            <button className={`btn ${marked[q.id] ? 'border-violet-300 bg-violet-50 text-violet-700' : ''}`} onClick={() => setMarked((m) => ({ ...m, [q.id]: !m[q.id] }))}>
              <Flag size={14} /> {marked[q.id] ? 'Marked' : 'Mark for review'}
            </button>
            {chosen !== undefined && !reveal && (
              <button className="btn btn-ghost" onClick={() => setAnswers(({ [q.id]: _, ...rest }) => rest)}>
                Clear
              </button>
            )}
            {mode === 'drill' && chosen !== undefined && !reveal && (
              <button className="btn btn-gold" onClick={() => setChecked((c) => ({ ...c, [q.id]: true }))}>
                Check answer
              </button>
            )}
            <span className="flex-1" />
            {i < questions.length - 1 ? (
              <button className="btn btn-primary" onClick={() => setI(i + 1)}>
                Next <ChevronRight size={15} />
              </button>
            ) : (
              <button className="btn btn-primary" onClick={() => confirm(`Submit? ${questions.length - answeredCount} unanswered.`) && submit()}>
                <Send size={14} /> Submit
              </button>
            )}
          </div>
        </div>
      </div>

      <aside className="card h-fit space-y-3 p-4 lg:sticky lg:top-6">
        <div className="text-sm font-semibold text-slate-700">
          {answeredCount}/{questions.length} answered
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {questions.map((qq, k) => {
            const a = answers[qq.id];
            let cls = 'bg-slate-100 text-slate-600';
            if (mode === 'drill' && checked[qq.id]) cls = a === qq.answer ? 'bg-emerald-600 text-white' : 'bg-red-500 text-white';
            else if (a !== undefined) cls = 'bg-navy-700 text-white';
            return (
              <button
                key={qq.id}
                onClick={() => setI(k)}
                className={`relative h-8 rounded text-xs font-semibold ${cls} ${k === i ? 'ring-2 ring-gold ring-offset-1' : ''}`}
              >
                {k + 1}
                {marked[qq.id] && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-violet-500 ring-2 ring-white" />}
              </button>
            );
          })}
        </div>
        <button className="btn btn-primary w-full" onClick={() => confirm(`Submit? ${questions.length - answeredCount} unanswered.`) && submit()}>
          <Send size={14} /> Submit test
        </button>
        {Number(state?.negative) > 0 && <p className="text-xs text-slate-500">Negative marking: −{state.negative} per wrong answer.</p>}
      </aside>
    </div>
  );
}
