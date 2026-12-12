import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Zap, Search } from 'lucide-react';
import api from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty, Stat, Tag, Pager, SeatStrip, fmtDateTime } from '../../components/ui';

// The "Race room": a live, visible proof that seats cannot be overbooked.
function RaceRoom() {
  const [cfg, setCfg] = useState({ requests: 50, seats: 5 });
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setRun(null);
    try { const { data } = await api.post('/admin/loadtest/run', cfg, { timeout: 60000 }); setRun(data); toast[data.correct ? 'success' : 'error'](`${data.succeeded} of ${data.requests} got a seat`); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-ink px-5 py-4 text-paper">
        <div>
          <p className="kicker text-paper/60">Registration-day simulator</p>
          <h2 className="text-2xl font-extrabold">Race room</h2>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs">Students<input type="number" min="2" max="200" className="field mono mt-1 w-20 py-1 text-ink" value={cfg.requests} onChange={(e) => setCfg({ ...cfg, requests: +e.target.value })} /></label>
          <label className="text-xs">Seats<input type="number" min="1" max="50" className="field mono mt-1 w-16 py-1 text-ink" value={cfg.seats} onChange={(e) => setCfg({ ...cfg, seats: +e.target.value })} /></label>
          <button className="btn btn-signal" style={{ boxShadow: '3px 3px 0 #fffdf8' }} onClick={go} disabled={busy}><Zap className="h-4 w-4" /> {busy ? 'Racing…' : 'Fire all at once'}</button>
        </div>
      </div>
      <div className="p-5">
        {!run && !busy && <p className="text-sm text-muted">Creates {cfg.requests} paid test students and a fresh {cfg.seats}-seat course, then fires all {cfg.requests} register requests at the same instant. A correct system seats exactly {cfg.seats}. (Same test as <span className="mono">npm run loadtest</span>.)</p>}
        {busy && <p className="mono text-sm">Firing {cfg.requests} simultaneous POST /api/registrations …</p>}
        {run && (
          <div className="grid gap-5 md:grid-cols-[auto_1fr] md:items-center">
            <div className="text-center">
              <p className={`stamp ${run.correct ? 'text-ok' : 'text-bad'}`}>{run.succeeded} / {run.requests}</p>
              <p className="mono mt-3 text-xs text-muted">{run.seats} seats · {run.totalMs} ms · enrolled = {run.enrolledCount}</p>
            </div>
            <div>
              <div className="flex flex-wrap gap-1" aria-label="One square per request: dark = got a seat">
                {run.outcomes.map((o) => (
                  <span key={o.bot} title={`Bot ${o.bot}: ${o.status} ${o.message} (${o.ms} ms)`} className={`pop grid h-6 w-6 place-items-center rounded-sm border-2 text-[9px] font-bold mono ${o.ok ? 'border-ink bg-ok text-white' : 'border-hair text-muted'}`} style={{ animationDelay: `${o.bot * 12}ms` }}>
                    {o.ok ? '✓' : ''}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-sm">{run.correct ? <><b>No overbooking.</b> {run.rejected} requests were told “Course full” — the atomic <span className="mono">UPDATE … WHERE enrolled_count &lt; total_seats</span> let exactly {run.seats} through.</> : 'Mismatch — investigate!'}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Students() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const { data, loading, error, reload } = useApi(async () => (await api.get('/admin/students', { params: { search, page, limit: 6 } })).data, [search, page]);
  return (
    <section className="panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink px-4 py-3">
        <h2 className="text-lg font-extrabold">Students</h2>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(q.trim()); }}>
          <label htmlFor="ss" className="sr-only">Search by name or roll number</label>
          <input id="ss" className="field w-52 py-1.5" placeholder="Name or roll number" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-sm" aria-label="Search"><Search className="h-4 w-4" /></button>
        </form>
      </div>
      {error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div> : loading && !data ? <div className="px-4"><Loading /></div> : data.items.length === 0 ? <Empty title="No students found" /> : (
        <div className="scroll-x"><table className="tbl">
          <thead><tr><th>Roll no</th><th>Name</th><th>Fee</th><th>Credits</th><th>Slot</th></tr></thead>
          <tbody>{data.items.map((s) => (
            <tr key={s.id}><td className="mono font-bold">{s.rollNumber}</td><td>{s.name} {s.isDefaulter && <Tag tone="bad">defaulter</Tag>}</td>
              <td><Tag status={s.feeStatus} /></td><td className="mono">{s.credits}</td><td className="mono text-xs">{fmtDateTime(s.slotStart)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      {data && <div className="px-4 pb-3"><Pager page={page} total={data.total} limit={6} onPage={setPage} /></div>}
    </section>
  );
}

export default function AdminDashboard() {
  const { data: s, loading, error, reload } = useApi(async () => (await api.get('/admin/stats')).data);
  if (loading) return <Loading label="Loading control room" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const paidPct = Math.round((s.challansPaid / Math.max(1, s.challansPaid + s.challansUnpaid)) * 100);

  return (
    <>
      <PageHeader kicker="Registrar office" title="Control room" sub="Everything happening on registration day, on one screen.">
        <Tag status={s.window?.isOpen ? 'open' : 'closed'}>Window {s.window?.isOpen ? 'open' : 'closed'}</Tag>
        <Link to="/admin/window" className="btn btn-sm">Manage window</Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Students" value={s.totalStudents} hint="active this semester" />
        <Stat label="Challans paid" value={`${s.challansPaid}`} hint={`${paidPct}% paid · ${s.challansUnpaid} unpaid`} tone="ok" />
        <Stat label="Registrations today" value={s.registrationsToday} hint={`${s.waitlisted} on waitlists`} />
        <Stat label="Courses nearly full" value={s.nearlyFullCourses.length} hint="≥ 80% taken or ≤ 2 seats left" tone="signal" />
      </div>

      <div className="mt-6"><RaceRoom /></div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <section className="panel">
          <h2 className="border-b-2 border-ink px-4 py-3 text-lg font-extrabold">Nearly full</h2>
          {s.nearlyFullCourses.length === 0 ? <Empty title="Plenty of seats everywhere" /> : (
            <ul className="divide-y divide-dashed divide-hair">
              {s.nearlyFullCourses.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1"><p className="mono font-bold">{c.code}</p><p className="truncate text-xs text-muted">{c.title}</p></div>
                  <SeatStrip total={c.totalSeats} taken={c.enrolledCount} />
                  <span className={`flap ${c.remainingSeats === 0 ? 'flap-0' : ''}`}>{c.remainingSeats === 0 ? 'FULL' : String(c.remainingSeats).padStart(2, '0')}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Students />
      </div>
    </>
  );
}
