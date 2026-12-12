import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import useLiveSeats from '../lib/useLiveSeats';

const STUDENT = [
  ['/student', 'Today', true], ['/student/fee', 'Fee & challan'], ['/student/register', 'Register courses'],
  ['/student/courses', 'My courses'], ['/student/datesheet', 'Date sheet & exams'], ['/student/results', 'Results & CGPA'],
];
const ADMIN = [
  ['/admin', 'Control room', true], ['/admin/courses', 'Courses'], ['/admin/challans', 'Challans'],
  ['/admin/window', 'Window & reports'], ['/admin/exams', 'Exams & date sheet'], ['/admin/results', 'Publish results'], ['/admin/ledger', 'Fraud ledger'],
];

export function Brand({ light }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`grid h-8 w-8 place-items-center rounded-md ${light ? 'bg-paper' : 'bg-ink'}`} aria-hidden="true">
        <span className="h-4 w-4 rounded-full border-[3.5px] border-signal" />
      </span>
      <span className={`font-display text-xl font-extrabold tracking-tight ${light ? 'text-paper' : 'text-ink'}`}>Queue<span className="text-signal">Zero</span></span>
    </span>
  );
}

// Departure-board ticker of live seat counts across the top of every page
function SeatTicker({ role }) {
  const [courses, setCourses] = useState([]);
  const { seats, connected } = useLiveSeats();
  useEffect(() => {
    api.get(role === 'admin' ? '/admin/courses' : '/courses', { params: { limit: 50 } })
      .then(({ data }) => setCourses(data.items.filter((c) => !c.code.startsWith('RACE'))))
      .catch(() => {});
  }, [role]);
  if (!courses.length) return null;
  const rows = courses.map((c) => {
    const live = seats[c.id];
    const left = live ? live.remainingSeats : c.totalSeats - c.enrolledCount;
    return { ...c, left, flash: live && Date.now() - live.at < 1500 };
  });
  const items = [...rows, ...rows];
  return (
    <div className="no-print flex items-center overflow-hidden border-t border-white/10 bg-ink text-[12px] text-paper">
      <span className="mono z-10 flex shrink-0 items-center gap-1.5 bg-signal px-3 py-1.5 font-bold uppercase tracking-wider text-white">
        <span className={`h-2 w-2 rounded-full ${connected ? 'animate-pulse bg-white' : 'bg-white/40'}`} />
        {connected ? 'Live seats' : 'Seats'}
      </span>
      <div className="relative flex-1 overflow-hidden">
        <div className="ticker-track flex w-max gap-8 px-4 py-1.5">
          {items.map((c, i) => (
            <span key={`${c.id}-${i}`} className={`mono flex items-center gap-2 whitespace-nowrap ${c.flash ? 'text-[#ffd23f]' : ''}`}>
              <b>{c.code}</b>
              <span className={`flap ${c.left === 0 ? 'flap-0' : ''}`}>{String(c.left).padStart(2, '0')}</span>
              <span className="text-paper/60">{c.left === 0 ? 'FULL' : 'left'}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const links = user?.role === 'admin' ? ADMIN : STUDENT;
  useEffect(() => setOpen(false), [pathname]);

  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {links.map(([to, label, end], i) => (
        <NavLink key={to} to={to} end={end}
          className={({ isActive }) => `group flex items-center gap-3 rounded-md border-2 px-3 py-2 text-sm font-semibold transition ${isActive ? 'border-ink bg-ink text-paper shadow-[3px_3px_0_var(--color-signal)]' : 'border-transparent hover:border-ink'}`}>
          <span className="mono text-[11px] opacity-60">{String(i + 1).padStart(2, '0')}</span>
          {label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-signal focus:px-3 focus:py-2 focus:text-white">Skip to content</a>
      <header className="no-print sticky top-0 z-30 bg-ink">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2">
            <button className="grid h-9 w-9 place-items-center rounded-md text-paper lg:hidden" onClick={() => setOpen((v) => !v)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
              {open ? <X /> : <Menu />}
            </button>
            <Link to={user?.role === 'admin' ? '/admin' : '/student'}><Brand light /></Link>
            <span className="tag ml-1 hidden border-paper/40 text-paper/80 sm:inline-flex">{user?.role === 'admin' ? 'Admin portal' : 'Student portal'}</span>
          </div>
          <div className="flex items-center gap-2 text-paper">
            <Link to="/verify" className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-sm font-semibold hover:bg-white/10 sm:flex"><ShieldCheck className="h-4 w-4" /> Verify challan</Link>
            <div className="hidden text-right leading-tight md:block">
              <p className="text-sm font-semibold">{user?.name}</p>
              <p className="mono text-[11px] text-paper/60">{user?.rollNumber}</p>
            </div>
            <button className="btn btn-sm btn-signal" style={{ boxShadow: 'none', borderColor: 'var(--color-signal)' }} onClick={() => { logout(); navigate('/login'); }}>
              <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
        <SeatTicker role={user?.role} />
      </header>

      {open && (
        <div className="no-print fixed inset-0 z-20 bg-ink/40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute left-0 top-[88px] h-full w-72 border-r-2 border-ink bg-card p-4" onClick={(e) => e.stopPropagation()}>{nav}</div>
        </div>
      )}

      <div className="mx-auto flex max-w-7xl gap-8 px-4 py-6">
        <aside className="no-print sticky top-[112px] hidden h-fit w-56 shrink-0 lg:block">
          {nav}
          <div className="mt-6 border-t-2 border-dashed border-hair pt-4 text-xs text-muted">
            <p className="kicker mb-1">Signed in</p>
            <p className="font-semibold text-ink">{user?.name}</p>
            <p className="mono">{user?.rollNumber}{user?.semester ? ` · Sem ${user.semester}` : ''}</p>
          </div>
        </aside>
        <main id="main" key={pathname} className="page-in min-w-0 flex-1 pb-16"><Outlet /></main>
      </div>
    </div>
  );
}
