import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../api';
import { Loading, ErrorState, useConfirm } from '../../components/ui';

const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export default function TakeExam() {
  const { id } = useParams();
  const [exam, setExam] = useState(null);
  const [answers, setAnswers] = useState({});
  const [saveState, setSaveState] = useState({});
  const [left, setLeft] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const offset = useRef(0); // server clock - client clock
  const fired = useRef(false);
  const [confirm, dialog] = useConfirm();

  // Start or resume: the server returns the same attempt, its deadline and the answers saved so far
  const start = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.post(`/exams/${id}/start`);
      offset.current = new Date(data.serverNow).getTime() - Date.now();
      setExam(data);
      setAnswers(data.answers || {});
    } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { start(); }, [start]);

  const submit = useCallback(async (auto = false) => {
    if (fired.current) return;
    fired.current = true; setSubmitting(true);
    try {
      const { data } = await api.post(`/exams/${id}/submit`, { answers, auto });
      setDone(data);
      toast.success(auto ? 'Time is up — your exam was submitted automatically.' : 'Exam submitted.');
    } catch (e) {
      if (e.data?.status || e.response?.status === 403) setDone({ status: e.data?.status || 'auto_submitted', message: e.message }); else { setError(e.message); fired.current = false; }
    } finally { setSubmitting(false); }
  }, [answers, id]);

  // Countdown from the server's deadline (refresh-proof); auto-submit at 00:00
  useEffect(() => {
    if (!exam || done) return undefined;
    const tick = () => {
      const ms = new Date(exam.deadline).getTime() - (Date.now() + offset.current);
      setLeft(ms);
      if (ms <= 0) submit(true);
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [exam, done, submit]);

  const choose = async (qid, option) => {
    setAnswers((a) => ({ ...a, [qid]: option }));
    setSaveState((s) => ({ ...s, [qid]: 'saving' }));
    try { await api.patch(`/exams/${id}/answers`, { questionId: qid, option }); setSaveState((s) => ({ ...s, [qid]: 'saved' })); } catch (e) { setSaveState((s) => ({ ...s, [qid]: 'error' })); toast.error(e.message); }
  };

  if (error) return <div className="mx-auto max-w-2xl"><ErrorState message={error} onRetry={start} /><Link to="/student/datesheet" className="btn mt-4">← Back to exams</Link></div>;
  if (done) {
    return (
      <div className="panel pop mx-auto max-w-lg p-8 text-center">
        <p className="kicker">{exam?.title}</p>
        <p className="stamp mt-4 text-ok">{done.status === 'auto_submitted' ? 'Auto-submitted' : 'Submitted'}</p>
        <p className="mt-6 text-sm text-muted">{done.message || done.error || 'Your answers are graded automatically. Marks appear under Results once the admin publishes them.'}</p>
        <Link to="/student/datesheet" className="btn btn-ink mt-6">Back to exams</Link>
      </div>
    );
  }
  if (!exam) return <Loading label="Starting exam" />;

  const answered = Object.keys(answers).length;
  const danger = left !== null && left < 60000;
  return (
    <>
      {dialog}
      <div className="sticky top-[96px] z-10 -mx-4 mb-6 flex flex-wrap items-center justify-between gap-3 border-y-2 border-ink bg-card px-4 py-3 sm:mx-0 sm:rounded-md sm:border-2">
        <div><p className="kicker">Online exam</p><p className="font-display text-lg font-extrabold">{exam.title}</p></div>
        <div className="flex items-center gap-4">
          <span className="mono text-sm">{answered}/{exam.questions.length} answered</span>
          <span role="timer" aria-live="off" className={`flap text-2xl ${danger ? 'flap-0 animate-pulse' : ''}`}>{left === null ? '--:--' : fmt(left)}</span>
          <button className="btn btn-signal" disabled={submitting} onClick={async () => { if (await confirm({ title: 'Submit exam now?', body: `${exam.questions.length - answered} question(s) unanswered. You can’t change answers after submitting.`, confirm: 'Submit' })) submit(false); }}>
            {submitting ? 'Submitting…' : 'Submit'}
          </button>
        </div>
      </div>
      <p className="mb-4 text-xs text-muted">Answers save to the server as you click. Refreshing this page keeps your answers and the timer — the start time lives on the server.</p>
      <ol className="grid gap-4">
        {exam.questions.map((q, i) => (
          <li key={q.id} className="panel p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold"><span className="mono mr-2 text-signal">Q{String(i + 1).padStart(2, '0')}</span>{q.text}</p>
              <span className="mono shrink-0 text-[11px] text-muted">{saveState[q.id] === 'saving' ? 'saving…' : saveState[q.id] === 'saved' ? '✓ saved' : saveState[q.id] === 'error' ? '⚠ not saved' : `${q.marks} mark`}</span>
            </div>
            <fieldset className="mt-3 grid gap-2 sm:grid-cols-2">
              <legend className="sr-only">Options for question {i + 1}</legend>
              {q.options.map((o, oi) => {
                const on = answers[q.id] === oi;
                return (
                  <label key={oi} className={`flex cursor-pointer items-center gap-3 rounded-md border-2 px-3 py-2 text-sm transition ${on ? 'border-ink bg-ink text-paper' : 'border-hair hover:border-ink'}`}>
                    <input type="radio" className="sr-only" name={`q${q.id}`} checked={on} onChange={() => choose(q.id, oi)} />
                    <span className="mono text-xs font-bold">{'ABCD'[oi]}</span>{o}
                  </label>
                );
              })}
            </fieldset>
          </li>
        ))}
      </ol>
    </>
  );
}
