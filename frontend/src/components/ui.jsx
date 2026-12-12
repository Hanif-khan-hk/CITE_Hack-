import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { AlertTriangle, Inbox, RotateCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// ---------- data hook: loading / error / reload for every page ----------
export function useApi(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const load = useCallback(async (silent = false) => {
    if (!silent) setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const data = await fnRef.current();
      setState({ data, loading: false, error: '' });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  const setData = useCallback((d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })), []);
  return { ...state, reload: load, setData };
}

// ---------- layout primitives ----------
export function PageHeader({ kicker, title, children, sub }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {kicker && <p className="kicker mb-1">{kicker}</p>}
        <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-muted">{sub}</p>}
      </div>
      {children && <div className="no-print flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Loading({ label = 'Loading' }) {
  return (
    <div role="status" className="flex items-center gap-3 py-10 text-sm text-muted">
      <span className="flex gap-1" aria-hidden="true">
        {[0, 1, 2].map((i) => <span key={i} className="h-2.5 w-2.5 animate-bounce rounded-sm bg-ink" style={{ animationDelay: `${i * 120}ms` }} />)}
      </span>
      <span className="mono">{label}…</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div role="alert" className="panel flex flex-wrap items-center gap-4 p-4" style={{ borderColor: 'var(--color-bad)', boxShadow: '4px 4px 0 var(--color-bad)' }}>
      <AlertTriangle className="h-6 w-6 text-bad" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">That didn’t work</p>
        <p className="text-sm text-muted">{message}</p>
      </div>
      {onRetry && <button className="btn btn-sm" onClick={() => onRetry()}><RotateCw className="h-4 w-4" /> Retry</button>}
    </div>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <Inbox className="h-8 w-8 text-muted" aria-hidden="true" />
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Notice({ tone = 'info', title, children, action }) {
  return (
    <div className={`tag-${tone} flex flex-wrap items-center gap-3 border-2 p-3.5 text-sm`} style={{ borderRadius: 6 }} role={tone === 'bad' ? 'alert' : 'status'}>
      <div className="min-w-0 flex-1 text-ink">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className="text-ink/80">{children}</div>}
      </div>
      {action}
    </div>
  );
}

const TAGS = {
  paid: ['ok', 'Paid'], generated: ['warn', 'Unpaid'], rejected: ['bad', 'Rejected'],
  registered: ['ok', 'Registered'], waitlisted: ['warn', 'Waitlisted'], dropped: ['mute', 'Dropped'],
  submitted: ['ok', 'Submitted'], auto_submitted: ['info', 'Auto-submitted'], in_progress: ['warn', 'In progress'],
  open: ['ok', 'Open'], closed: ['bad', 'Closed'], published: ['ok', 'Published'], draft: ['mute', 'Draft'], revised: ['signal', 'Revised'],
};
export function Tag({ status, children, tone }) {
  const [t, label] = TAGS[status] || [tone || 'mute', status];
  return <span className={`tag tag-${tone || t}`}>{children || label}</span>;
}

export function Stat({ label, value, hint, tone }) {
  const color = { signal: 'text-signal', ok: 'text-ok', bad: 'text-bad', warn: 'text-warn' }[tone] || '';
  return (
    <div className="panel p-4">
      <p className="kicker">{label}</p>
      <p className={`mt-1 font-display text-4xl font-extrabold ${color}`}>{typeof value === 'number' ? <CountUp to={value} /> : value ?? '—'}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

// Numbers count up on first paint (skipped for reduced-motion users)
export function CountUp({ to, decimals = 0, ms = 900 }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(to); return; }
    let raf; const t0 = performance.now();
    const tick = (t) => { const p = Math.min(1, (t - t0) / ms); setV(to * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString('en-US')}</>;
}

// Animated progress ring (e.g. CGPA out of 4)
export function Ring({ value, max, size = 120, stroke = 12, tone = 'var(--color-signal)', children }) {
  const r = (size - stroke) / 2; const len = 2 * Math.PI * r;
  const off = len * (1 - Math.min(1, Math.max(0, value / max)));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-hair)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={len} strokeDashoffset={off} className="ring-fill" style={{ '--len': len }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

// Animated horizontal bar
export function Bar({ value, max, tone }) {
  const pct = Math.min(100, (value / Math.max(1, max)) * 100);
  const bg = tone || (pct >= 100 ? 'bg-signal' : pct >= 75 ? 'bg-warn' : 'bg-ok');
  return <div className="h-2.5 w-full overflow-hidden rounded-full border-2 border-ink bg-paper"><div className={`bar-fill h-full ${bg}`} style={{ width: `${pct}%` }} /></div>;
}

// Seat strip: one block per seat (scaled down for big courses), filled = taken
export function SeatStrip({ total, taken, max = 20 }) {
  const scale = total > max ? total / max : 1;
  const n = Math.min(total, max);
  const filled = Math.round(taken / scale);
  return (
    <span className="inline-flex gap-[3px]" aria-label={`${taken} of ${total} seats taken`}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={`h-3 w-1.5 rounded-[1px] ${i < filled ? (taken >= total ? 'bg-signal' : taken / total >= 0.75 ? 'bg-warn' : 'bg-ok') : 'border border-ink/40'}`} />
      ))}
    </span>
  );
}

export function Pager({ page, total, limit, onPage }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return <p className="mono mt-3 text-xs text-muted">{total} row{total === 1 ? '' : 's'}</p>;
  return (
    <div className="no-print mt-4 flex items-center justify-between gap-2 text-sm">
      <span className="mono text-xs text-muted">Page {page} / {pages} · {total} rows</span>
      <div className="flex gap-2">
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Prev</button>
        <button className="btn btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next →</button>
      </div>
    </div>
  );
}

// Promise-based confirm modal on the native <dialog> (Esc + focus trap handled by the browser)
export function useConfirm() {
  const [req, setReq] = useState(null);
  const ref = useRef(null);
  useEffect(() => { if (req) ref.current?.showModal(); }, [req]);
  const ask = (opts) => new Promise((resolve) => setReq({ ...opts, resolve }));
  const close = (v) => { ref.current?.close(); req?.resolve(v); setReq(null); };
  const dialog = req && (
    <dialog ref={ref} onCancel={() => close(false)} className="panel m-auto w-[min(28rem,calc(100vw-2rem))] p-0 backdrop:bg-ink/50">
      <div className="p-5">
        <p className="kicker mb-1">Please confirm</p>
        <h2 className="text-xl font-extrabold">{req.title}</h2>
        {req.body && <p className="mt-2 text-sm text-muted">{req.body}</p>}
      </div>
      <div className="flex justify-end gap-2 border-t-2 border-ink bg-paper p-3">
        <button className="btn btn-sm" onClick={() => close(false)}>Cancel</button>
        <button className={`btn btn-sm ${req.danger ? 'btn-signal' : 'btn-ink'}`} autoFocus onClick={() => close(true)}>{req.confirm || 'Confirm'}</button>
      </div>
    </dialog>
  );
  return [ask, dialog];
}

export function ProtectedRoute({ role, children }) {
  const { user, token, loading } = useAuth();
  if (loading) return <div className="p-8"><Loading label="Checking session" /></div>;
  if (!token || !user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/denied" replace />;
  return children;
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const money = (n) => `PKR ${Number(n || 0).toLocaleString('en-US')}`;
