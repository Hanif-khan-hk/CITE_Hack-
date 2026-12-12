import { Link } from 'react-router-dom';
import { Printer, Timer } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useApi, PageHeader, Loading, ErrorState, Empty, Tag, Notice, fmtDate, fmtDateTime } from '../../components/ui';

const endTime = (start, mins) => { const [h, m] = start.split(':').map(Number); const t = h * 60 + m + mins; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

export default function DateSheet() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi(async () => {
    const [ds, av] = await Promise.all([api.get('/exams/datesheet/my'), api.get('/exams/available')]);
    return { ds: ds.data, exams: av.data.items };
  });
  if (loading) return <Loading label="Building your date sheet" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const { ds, exams } = data;

  return (
    <>
      <PageHeader kicker="Built from your registered courses only" title="Date sheet & exams">
        {ds.published && ds.items.length > 0 && <button className="btn" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</button>}
      </PageHeader>

      {ds.feeBlocked && <div className="mb-4"><Notice tone="bad" title="Exam entry blocked: fee unpaid" action={<Link to="/student/fee" className="btn btn-sm btn-signal">Pay fee</Link>}>You cannot sit any exam until your semester challan is paid.</Notice></div>}

      <section className={`panel ${ds.feeBlocked ? 'opacity-90' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink p-4">
          <div><p className="kicker">Admit card · midterms & finals</p><p className="font-semibold">{user.name} · <span className="mono">{user.rollNumber}</span></p></div>
          {ds.feeBlocked ? <span className="stamp text-base text-bad">Entry blocked</span> : ds.published ? <Tag status="published" /> : <Tag status="draft">Not published</Tag>}
        </div>
        {!ds.published ? <Empty title="Date sheet not published yet">The exams office publishes it after the clash check passes. You’ll get an inbox message.</Empty>
          : ds.items.length === 0 ? <Empty title="No exams for your courses">Register for courses to see their exams here.</Empty> : (
            <div className="scroll-x"><table className="tbl">
              <thead><tr><th>Date</th><th>Time</th><th>Course</th><th>Type</th><th>Room</th><th /></tr></thead>
              <tbody>{ds.items.map((e) => (
                <tr key={e.examId}>
                  <td className="font-semibold">{fmtDate(e.date)}</td>
                  <td className="mono">{e.startTime}–{endTime(e.startTime, e.durationMinutes)}</td>
                  <td><span className="mono font-bold">{e.code}</span> <span className="text-muted">{e.course}</span></td>
                  <td className="capitalize">{e.type}</td>
                  <td className="mono font-bold">{e.room}</td>
                  <td>{e.revised && <Tag status="revised" />}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
      </section>

      <section className="panel no-print mt-6">
        <h2 className="flex items-center gap-2 border-b-2 border-ink px-4 py-3 text-lg font-extrabold"><Timer className="h-5 w-5" /> Online exams</h2>
        {exams.length === 0 ? <Empty title="No online exams">Online MCQ exams for your registered courses appear here.</Empty> : (
          <ul className="divide-y divide-dashed divide-hair">
            {exams.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-4 px-4 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{x.title}</p>
                  <p className="mono text-xs text-muted">{x.questionCount} MCQs · {x.totalMarks} marks · {x.durationMinutes} min · window {fmtDateTime(x.opensAt)} → {fmtDateTime(x.closesAt)}</p>
                </div>
                {x.attemptStatus && x.attemptStatus !== 'in_progress' && <Tag status={x.attemptStatus} />}
                {x.canTake ? <Link to={`/student/exam/${x.id}`} className="btn btn-signal">{x.attemptStatus === 'in_progress' ? 'Resume exam' : 'Take exam'}</Link>
                  : <span className="tag tag-mute">{x.blockedReason}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
