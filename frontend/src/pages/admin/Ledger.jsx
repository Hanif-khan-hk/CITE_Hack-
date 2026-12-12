import { useState } from 'react';
import { ShieldCheck, ShieldAlert, RotateCw, Wallet, Ban, BookPlus, Hourglass, BookMinus, ArrowUpCircle, CalendarClock, Activity, Link2 } from 'lucide-react';
import api from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty } from '../../components/ui';

// Each ledger action -> icon, colour and a plain-English sentence
const KIND = {
  'fee.paid': { icon: Wallet, tone: 'ok', group: 'Fees', say: (d, a) => <><b>{d.student || a}</b> paid the semester fee{d.amount ? <> of <b>PKR {Number(d.amount).toLocaleString('en-US')}</b></> : null}{d.challan ? <> · challan <span className="mono">{d.challan}</span></> : null}</> },
  'fee.rejected': { icon: Ban, tone: 'bad', group: 'Fees', say: (d, a) => <>Challan <b className="mono">{d.challan}</b> was <b>rejected</b> by {a}{d.reason ? <>: “{d.reason}”</> : null}</> },
  'seat.registered': { icon: BookPlus, tone: 'info', group: 'Seats', say: (d) => <><b>{d.student}</b> took a seat in <b>{d.course}</b></> },
  'seat.waitlisted': { icon: Hourglass, tone: 'warn', group: 'Seats', say: (d) => <><b>{d.student}</b> joined the waitlist for <b>{d.course}</b>{d.position ? <> at #{d.position}</> : null}</> },
  'seat.dropped': { icon: BookMinus, tone: 'mute', group: 'Seats', say: (d) => <><b>{d.student}</b> dropped <b>{d.course}</b>{d.promoted ? <>, so <b>{d.promoted}</b> got the seat</> : ', freeing a seat'}</> },
  'seat.promoted': { icon: ArrowUpCircle, tone: 'signal', group: 'Seats', say: (d) => <><b>{d.student}</b> was promoted from the waitlist into <b>{d.course}</b></> },
  'window.update': { icon: CalendarClock, tone: 'mute', group: 'Window', say: (d, a) => <><b>{a}</b> {d.isOpen === true || d.isOpen === 'true' ? 'opened' : 'closed'} registration for <b>semester {d.semester}</b></> },
};
const FALLBACK = { icon: Activity, tone: 'mute', group: 'Other', say: (d) => Object.entries(d).filter(([, v]) => v != null).map(([k, v]) => `${k}: ${v}`).join(' · ') };
const DOT = { ok: 'bg-ok text-white', bad: 'bg-bad text-white', info: 'bg-info text-white', warn: 'bg-warn text-white', signal: 'bg-signal text-white', mute: 'bg-paper text-ink' };

function ago(d) {
  const s = Math.round((Date.now() - new Date(d)) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`; return new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}
const dayLabel = (d) => {
  const x = new Date(d); const t = new Date(); const y = new Date(Date.now() - 86400000);
  if (x.toDateString() === t.toDateString()) return 'Today'; if (x.toDateString() === y.toDateString()) return 'Yesterday';
  return x.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
};

export default function Ledger() {
  const [filter, setFilter] = useState('All');
  const { data, loading, error, reload } = useApi(async () => (await api.get('/admin/ledger')).data);
  if (loading) return <Loading label="Re-hashing the chain" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const ok = data.integrity.ok;
  const rows = data.items.map((r) => ({ ...r, k: KIND[r.action] || FALLBACK }));
  const groups = ['All', ...new Set(rows.map((r) => r.k.group))];
  const shown = rows.filter((r) => filter === 'All' || r.k.group === filter);
  const byDay = shown.reduce((m, r) => { const l = dayLabel(r.at); (m[l] ||= []).push(r); return m; }, {});

  return (
    <>
      <PageHeader kicker="Tamper-evident audit trail" title="Fraud ledger"
        sub="Every payment, rejection and seat change is chained to the one before it with a SHA-256 hash. Quietly editing or deleting any past entry breaks the chain, and this check catches it.">
        <button className="btn" onClick={() => reload()}><RotateCw className="h-4 w-4" /> Re-verify</button>
      </PageHeader>

      <section className="panel mb-6 flex flex-wrap items-center gap-5 p-5" style={{ boxShadow: `5px 5px 0 ${ok ? 'var(--color-ok)' : 'var(--color-bad)'}` }}>
        {ok ? <ShieldCheck className="h-12 w-12 text-ok" /> : <ShieldAlert className="h-12 w-12 text-bad" />}
        <div className="flex-1">
          <p className={`stamp text-xl ${ok ? 'text-ok' : 'text-bad'}`}>{ok ? 'Chain intact' : `Broken at #${data.integrity.brokenAt}`}</p>
          <p className="mt-3 text-sm text-muted">{data.integrity.entries} entries re-checked just now. {ok ? 'Nothing has been edited or deleted.' : 'An entry was changed after it was written.'}</p>
        </div>
      </section>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filter events">
        {groups.map((g) => (
          <button key={g} role="tab" aria-selected={filter === g} onClick={() => setFilter(g)} className={`btn btn-sm ${filter === g ? 'btn-ink' : ''}`}>
            {g} <span className="mono text-[11px] opacity-70">{g === 'All' ? rows.length : rows.filter((r) => r.k.group === g).length}</span>
          </button>
        ))}
      </div>

      <section className="panel p-5 sm:p-6">
        {shown.length === 0 ? <Empty title="No events yet">Pay a challan or register a course to see entries appear.</Empty> : Object.entries(byDay).map(([day, list]) => (
          <div key={day} className="mb-6 last:mb-0">
            <p className="kicker mb-3">{day}</p>
            <ol className="relative ml-4 border-l-2 border-dashed border-hair">
              {list.map((r) => {
                const Icon = r.k.icon;
                return (
                  <li key={r.id} className="relative pb-4 pl-8 last:pb-0">
                    <span className={`absolute -left-[17px] top-0 grid h-8 w-8 place-items-center rounded-full border-2 border-ink ${DOT[r.k.tone]}`}><Icon className="h-4 w-4" /></span>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-1">
                      <p className="text-sm leading-6">{r.k.say(r.detail || {}, r.actor || 'System')}</p>
                      <time className="mono shrink-0 text-xs text-muted" dateTime={r.at} title={new Date(r.at).toLocaleString('en-GB')}>{ago(r.at)}</time>
                    </div>
                    <p className="mono mt-0.5 flex items-center gap-1 text-[11px] text-muted" title={`hash ${r.hash}\nprevious ${r.prevHash}`}>
                      <Link2 className="h-3 w-3" /> #{r.id} · sealed {r.hash.slice(0, 8)}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </section>
    </>
  );
}
