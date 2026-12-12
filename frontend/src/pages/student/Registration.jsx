import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search } from 'lucide-react';
import api from '../../api';
import useLiveSeats from '../../lib/useLiveSeats';
import { useApi, PageHeader, Loading, ErrorState, Empty, Tag, Notice, Pager, SeatStrip, fmtDateTime } from '../../components/ui';

const LIMIT = 8;

// Friendly explanations for every server rejection code
const WHY = {
  FEE_UNPAID: ['Fee unpaid', <>Pay your challan first. <Link className="underline" to="/student/fee">Go to Fee →</Link></>],
  DEFAULTER: ['Fee defaulter', 'Clear previous dues with the accounts office.'],
  WINDOW_CLOSED: ['Registration window closed', 'The registrar has closed registration for now.'],
  SLOT_NOT_STARTED: ['Your slot hasn’t started', 'Come back at your assigned time — this keeps the server calm for everyone.'],
  CREDIT_LIMIT: ['Credit limit reached', 'Drop a course first if you want this one.'],
  COURSE_FULL: ['Course full', 'All seats are taken. Join the waitlist — you’ll get the first seat that frees up.'],
  DUPLICATE: ['Already registered', 'You already hold a seat or waitlist spot in this course.'],
};

export default function Registration() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(null);
  const [problem, setProblem] = useState(null);
  const { seats, connected } = useLiveSeats();

  const { data, loading, error, reload } = useApi(async () => {
    const [c, r] = await Promise.all([api.get('/courses', { params: { page, limit: LIMIT, search: query } }), api.get('/registrations/my')]);
    return { courses: c.data, mine: r.data };
  }, [page, query]);

  const act = async (course, waitlist = false) => {
    if (busy) return; // one request at a time from this tab; server also rejects duplicates
    setBusy(course.id); setProblem(null);
    try {
      const { data: res } = await api.post('/registrations', { courseId: course.id, waitlist });
      toast.success(res.message);
      await reload(true);
    } catch (e) {
      setProblem({ code: e.code2, message: e.message, course });
      if (e.code2 !== 'COURSE_FULL') toast.error(e.message);
      await reload(true);
    } finally { setBusy(null); }
  };

  if (loading && !data) return <Loading label="Loading courses" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  const { courses, mine } = data;
  const held = Object.fromEntries(mine.items.map((r) => [r.course.id, r]));
  const slotLater = mine.slot && new Date(mine.slot) > new Date();
  const pct = Math.min(100, (mine.totalCredits / mine.maxCredits) * 100);

  return (
    <>
      <PageHeader kicker="Fair seat allocation" title="Course registration"
        sub="Seats are given by an atomic update on the server: when one seat is left and fifty students click, exactly one gets it. No refresh-racing needed." />

      <div className="mb-5 grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
        <div className="panel flex flex-wrap items-center gap-4 p-4">
          <div className="min-w-[180px] flex-1">
            <div className="flex justify-between text-sm"><span className="font-semibold">Credit hours</span><span className="mono">{mine.totalCredits} / {mine.maxCredits}</span></div>
            <div className="mt-1.5 h-3 overflow-hidden rounded-sm border-2 border-ink"><div className={`h-full ${pct >= 100 ? 'bg-signal' : 'bg-ink'}`} style={{ width: `${pct}%` }} /></div>
          </div>
          <Tag status={mine.window?.isOpen ? 'open' : 'closed'}>Window {mine.window?.isOpen ? 'open' : 'closed'}</Tag>
          <span className="mono flex items-center gap-1.5 text-xs text-muted"><span className={`h-2 w-2 rounded-full ${connected ? 'bg-ok' : 'bg-hair'}`} />{connected ? 'live seat feed' : 'seat feed offline'}</span>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(search.trim()); }}>
          <label htmlFor="q" className="sr-only">Search courses</label>
          <input id="q" className="field w-full md:w-56" placeholder="Search code or title" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="btn" aria-label="Search"><Search className="h-4 w-4" /></button>
        </form>
      </div>

      {slotLater && <div className="mb-4"><Notice tone="info" title={`Your registration slot opens ${fmtDateTime(mine.slot)}`}>You can browse now; the Register buttons unlock at your slot time.</Notice></div>}
      {!mine.window?.isOpen && <div className="mb-4"><Notice tone="bad" title="Registration window is closed">The registrar has closed registration. Any attempt is refused by the server as well.</Notice></div>}
      {problem && (
        <div className="mb-4">
          <Notice tone={problem.code === 'COURSE_FULL' ? 'warn' : 'bad'} title={`${problem.course.code}: ${WHY[problem.code]?.[0] || 'Could not register'}`}
            action={problem.code === 'COURSE_FULL' && <button className="btn btn-sm btn-ink" disabled={!!busy} onClick={() => act(problem.course, true)}>Join waitlist</button>}>
            <p>{problem.message}</p>{WHY[problem.code] && <p className="mt-1">{WHY[problem.code][1]}</p>}
          </Notice>
        </div>
      )}

      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between bg-ink px-4 py-2.5 text-paper">
          <h2 className="mono text-xs font-bold uppercase tracking-[0.2em]">Departures · Semester courses</h2>
          {loading && <span className="mono text-xs text-paper/60">refreshing…</span>}
        </div>
        {courses.items.length === 0 ? <Empty title="No courses match">Try another search.</Empty> : (
          <>
          {/* Phone: one card per course so the action button is always visible (no sideways scrolling) */}
          <ul className="divide-y-2 divide-dashed divide-hair sm:hidden" aria-label="Courses">
            {courses.items.map((c) => {
              const live = seats[c.id];
              const taken = live ? live.enrolledCount : c.enrolledCount;
              const total = live ? live.totalSeats : c.totalSeats;
              const left = total - taken;
              const mineRow = held[c.id];
              const flashing = live && Date.now() - live.at < 1500;
              return (
                <li key={c.id} className={`p-4 ${flashing ? 'flash' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="mono text-xs font-bold text-muted">{c.code} · {c.creditHours} cr</p>
                      <p className="font-semibold leading-snug">{c.title}</p>
                      {c.waitlistCount > 0 && <p className="mono text-[11px] text-muted">{c.waitlistCount} waiting</p>}
                    </div>
                    <span className={`flap shrink-0 ${left === 0 ? 'flap-0' : ''}`} aria-label={left === 0 ? 'Full' : `${left} seats left`}>{left === 0 ? 'FULL' : String(left).padStart(2, '0')}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="mono text-xs text-muted">{taken}/{total} taken</p>
                    {mineRow ? <Tag status={mineRow.status}>{mineRow.status === 'waitlisted' ? `Waitlist #${mineRow.waitlistPosition}` : 'Registered'}</Tag>
                      : left === 0 ? <button className="btn btn-sm min-h-11 px-4" disabled={!!busy || slotLater} onClick={() => act(c, true)}>{busy === c.id ? '…' : 'Join waitlist'}</button>
                        : <button className="btn btn-sm btn-signal min-h-11 px-5" disabled={!!busy || slotLater} onClick={() => act(c)}>{busy === c.id ? 'Holding seat…' : 'Register'}</button>}
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="scroll-x hidden sm:block">
            <table className="tbl">
              <thead><tr><th>Code</th><th>Course</th><th>Cr</th><th>Seats</th><th className="text-right">Left</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {courses.items.map((c) => {
                  const live = seats[c.id];
                  const taken = live ? live.enrolledCount : c.enrolledCount;
                  const total = live ? live.totalSeats : c.totalSeats;
                  const left = total - taken;
                  const mineRow = held[c.id];
                  const flashing = live && Date.now() - live.at < 1500;
                  return (
                    <tr key={c.id} className={flashing ? 'flash' : ''}>
                      <td className="mono font-bold">{c.code}</td>
                      <td><p className="font-semibold">{c.title}</p>{c.waitlistCount > 0 && <p className="mono text-[11px] text-muted">{c.waitlistCount} waiting</p>}</td>
                      <td className="mono">{c.creditHours}</td>
                      <td><SeatStrip total={total} taken={taken} /></td>
                      <td className="text-right"><span className={`flap ${left === 0 ? 'flap-0' : ''}`}>{left === 0 ? 'FULL' : String(left).padStart(2, '0')}</span></td>
                      <td className="text-right">
                        {mineRow ? <Tag status={mineRow.status}>{mineRow.status === 'waitlisted' ? `Waitlist #${mineRow.waitlistPosition}` : 'Registered'}</Tag>
                          : left === 0 ? <button className="btn btn-sm" disabled={!!busy || slotLater} onClick={() => act(c, true)}>{busy === c.id ? '…' : 'Join waitlist'}</button>
                            : <button className="btn btn-sm btn-signal" disabled={!!busy || slotLater} onClick={() => act(c)}>{busy === c.id ? 'Holding seat…' : 'Register'}</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
      <Pager page={courses.page} total={courses.total} limit={LIMIT} onPage={setPage} />
    </>
  );
}
