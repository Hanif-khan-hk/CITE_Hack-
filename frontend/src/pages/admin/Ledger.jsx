import { ShieldCheck, ShieldAlert, RotateCw } from 'lucide-react';
import api from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty, Tag, fmtDateTime } from '../../components/ui';

const TONE = { 'fee.paid': 'ok', 'fee.rejected': 'bad', 'seat.registered': 'info', 'seat.waitlisted': 'warn', 'seat.dropped': 'mute', 'seat.promoted': 'signal' };

export default function Ledger() {
  const { data, loading, error, reload } = useApi(async () => (await api.get('/admin/ledger')).data);
  if (loading) return <Loading label="Re-hashing the chain" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const ok = data.integrity.ok;

  return (
    <>
      <PageHeader kicker="Tamper-evident audit trail" title="Fraud ledger"
        sub="Every payment, rejection and seat change is appended with the SHA-256 hash of the entry before it. Quietly editing or deleting any past row breaks the chain, and this check catches it.">
        <button className="btn" onClick={() => reload()}><RotateCw className="h-4 w-4" /> Re-verify</button>
      </PageHeader>

      <section className="panel mb-6 flex flex-wrap items-center gap-5 p-5" style={{ boxShadow: `5px 5px 0 ${ok ? 'var(--color-ok)' : 'var(--color-bad)'}` }}>
        {ok ? <ShieldCheck className="h-12 w-12 text-ok" /> : <ShieldAlert className="h-12 w-12 text-bad" />}
        <div className="flex-1">
          <p className={`stamp text-xl ${ok ? 'text-ok' : 'text-bad'}`}>{ok ? 'Chain intact' : `Broken at #${data.integrity.brokenAt}`}</p>
          <p className="mono mt-3 text-xs text-muted">{data.integrity.entries} entries re-hashed{ok && data.integrity.head ? ` · head ${data.integrity.head}…` : ''}</p>
        </div>
      </section>

      <section className="panel">
        {data.items.length === 0 ? <Empty title="No events yet">Pay a challan or register a course to see entries appear.</Empty> : (
          <div className="scroll-x"><table className="tbl">
            <thead><tr><th>#</th><th>When</th><th>Event</th><th>Detail</th><th>Actor</th><th>Hash ← prev</th></tr></thead>
            <tbody>{data.items.map((r) => (
              <tr key={r.id}>
                <td className="mono text-xs">{r.id}</td><td className="mono text-xs">{fmtDateTime(r.at)}</td>
                <td><Tag tone={TONE[r.action] || 'mute'}>{r.action}</Tag></td>
                <td className="mono text-xs">{Object.entries(r.detail).filter(([, v]) => v != null).map(([k, v]) => `${k}=${v}`).join(' ')}</td>
                <td className="mono text-xs">{r.actor || 'system'}</td>
                <td className="mono text-[11px] text-muted">{r.hash.slice(0, 10)} ← {r.prevHash.slice(0, 10)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
