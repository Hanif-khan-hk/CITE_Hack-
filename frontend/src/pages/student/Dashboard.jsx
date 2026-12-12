import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, X, Clock } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useApi, PageHeader, Loading, ErrorState, Empty, Tag, money, fmtDate, fmtDateTime } from '../../components/ui';

function Countdown({ to }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const ms = Math.max(0, new Date(to) - now);
  const h = Math.floor(ms / 3600000); const m = Math.floor((ms % 3600000) / 60000); const s = Math.floor((ms % 60000) / 1000);
  return <span className="mono">{String(h).padStart(2, '0')}:{String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}</span>;
}

export default function Dashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi(async () => {
    const [fee, regs, cgpa, notes] = await Promise.all([
      api.get('/fees/my-challan').then((r) => r.data).catch(() => null),
      api.get('/registrations/my').then((r) => r.data),
      api.get('/results/cgpa').then((r) => r.data).catch(() => null),
      api.get('/exams/notifications').then((r) => r.data.items).catch(() => []),
    ]);
    return { fee, regs, cgpa, notes };
  });

  if (loading) return <Loading label="Loading your day" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const { fee, regs, cgpa, notes } = data;
  const slotLater = regs.slot && new Date(regs.slot) > new Date();
  const paid = fee?.status === 'paid';
  const windowOpen = regs.window?.isOpen;
  const ready = paid && windowOpen && !slotLater && !fee?.isDefaulter;

  // The "can I register right now?" checklist — every rule the server enforces, shown before the student tries
  const checks = [
    ['Registration window open', windowOpen, windowOpen ? `Closes ${fmtDateTime(regs.window.endTime)}` : 'Admin has closed registration'],
    ['Your slot has started', !slotLater, slotLater ? `Opens ${fmtDateTime(regs.slot)}` : `Since ${fmtDateTime(regs.slot)}`],
    ['Semester fee paid', paid && !fee?.isDefaulter, fee?.isDefaulter ? 'Fee defaulter: clear old dues' : paid ? `Code ${fee.verificationCode}` : `${money(fee?.amount)} due ${fmtDate(fee?.dueDate)}`],
    ['Credit hours available', regs.totalCredits < regs.maxCredits, `${regs.totalCredits} of ${regs.maxCredits} used`],
  ];

  return (
    <>
      <PageHeader kicker={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} title={`Hi, ${user.name.split(' ')[0]}.`}
        sub="Here is everything that decides whether you can register today." />

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="panel overflow-hidden">
          <div className={`flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink p-5 ${ready ? 'bg-ok-soft' : 'bg-signal-soft'}`}>
            <div>
              <p className="kicker">Registration pass</p>
              <p className="font-display text-2xl font-extrabold">{ready ? 'You’re cleared to register' : slotLater ? 'Your slot opens in' : 'Not cleared yet'}</p>
            </div>
            {slotLater ? <span className="flap text-2xl"><Countdown to={regs.slot} /></span>
              : ready ? <Link to="/student/register" className="btn btn-ink">Pick courses →</Link>
                : !paid ? <Link to="/student/fee" className="btn btn-signal">Pay fee →</Link> : null}
          </div>
          <ul className="divide-y divide-dashed divide-hair">
            {checks.map(([label, ok, hint]) => (
              <li key={label} className="flex items-center gap-3 px-5 py-3">
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${ok ? 'border-ok bg-ok text-white' : 'border-bad text-bad'}`}>{ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}</span>
                <span className="flex-1 text-sm font-semibold">{label}</span>
                <span className="mono text-right text-xs text-muted">{hint}</span>
              </li>
            ))}
          </ul>
          <p className="flex items-center gap-2 border-t-2 border-dashed border-hair px-5 py-3 text-xs text-muted">
            <Clock className="h-3.5 w-3.5" /> Slots are staggered by roll number so 8,000 students never hit the server in the same minute.
          </p>
        </section>

        <div className="grid gap-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="panel p-4"><p className="kicker">CGPA</p><p className="font-display text-4xl font-extrabold">{cgpa?.cgpa?.toFixed(2) ?? '—'}</p><Link to="/student/results" className="text-xs font-semibold underline">Results →</Link></div>
            <div className="panel p-4"><p className="kicker">Credits</p><p className="font-display text-4xl font-extrabold">{regs.totalCredits}<span className="text-lg text-muted">/{regs.maxCredits}</span></p><Link to="/student/courses" className="text-xs font-semibold underline">My courses →</Link></div>
          </div>
          <section className="panel">
            <h2 className="flex items-center gap-2 border-b-2 border-ink px-4 py-3 text-lg font-extrabold"><Bell className="h-4 w-4" /> Inbox
              {notes.some((n) => !n.isRead) && <span className="tag tag-signal ml-auto">{notes.filter((n) => !n.isRead).length} new</span>}
            </h2>
            {notes.length ? (
              <ul className="max-h-72 divide-y divide-dashed divide-hair overflow-y-auto">
                {notes.map((n) => (
                  <li key={n.id} className="px-4 py-3 text-sm">
                    <div className="flex items-center gap-2"><Tag tone={n.kind === 'seat' ? 'ok' : 'info'}>{n.kind}</Tag><span className="mono text-[11px] text-muted">{fmtDateTime(n.createdAt)}</span></div>
                    <p className="mt-1">{n.message}</p>
                  </li>
                ))}
              </ul>
            ) : <Empty title="Nothing new">Waitlist promotions and date sheet changes appear here.</Empty>}
          </section>
        </div>
      </div>

      <section className="panel mt-5">
        <h2 className="border-b-2 border-ink px-4 py-3 text-lg font-extrabold">This semester</h2>
        {regs.items.length ? (
          <div className="scroll-x"><table className="tbl"><thead><tr><th>Course</th><th>Title</th><th>Cr</th><th>Status</th></tr></thead><tbody>
            {regs.items.map((r) => <tr key={r.id}><td className="mono font-bold">{r.course.code}</td><td>{r.course.title}</td><td>{r.course.creditHours}</td><td><Tag status={r.status}>{r.status === 'waitlisted' ? `Waitlist #${r.waitlistPosition}` : undefined}</Tag></td></tr>)}
          </tbody></table></div>
        ) : <Empty title="No courses yet"><Link className="underline" to="/student/register">Register for courses</Link> once you are cleared.</Empty>}
      </section>
    </>
  );
}
