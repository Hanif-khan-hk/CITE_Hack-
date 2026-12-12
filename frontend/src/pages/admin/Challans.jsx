import { useState } from 'react';
import toast from 'react-hot-toast';
import { Search } from 'lucide-react';
import api from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty, Pager, Tag, useConfirm, money, fmtDateTime } from '../../components/ui';

const LIMIT = 10;
const FILTERS = [['', 'All'], ['paid', 'Paid'], ['generated', 'Unpaid'], ['rejected', 'Rejected']];

export default function Challans() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(null);
  const [confirm, dialog] = useConfirm();
  const { data, loading, error, reload } = useApi(async () => (await api.get('/admin/challans', { params: { status, page, limit: LIMIT, search } })).data, [status, page, search]);

  const reject = async (c) => {
    if (!(await confirm({ title: `Reject ${c.challanNumber}?`, body: `${c.name} (${c.rollNumber}) will see this challan as rejected and the public verifier will report it as REJECTED.`, danger: true, confirm: 'Reject challan' }))) return;
    setBusy(c.id);
    try { await api.patch(`/admin/challans/${c.id}/reject`); toast.success(`${c.challanNumber} rejected`); await reload(true); } catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };

  return (
    <>
      {dialog}
      <PageHeader kicker="Fee module" title="Challan management" sub="Every payment is also written to the hash-chained fraud ledger." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-md border-2 border-ink bg-card p-1" role="tablist" aria-label="Filter by status">
          {FILTERS.map(([v, l]) => (
            <button key={v} role="tab" aria-selected={status === v} onClick={() => { setStatus(v); setPage(1); }}
              className={`rounded px-3 py-1 text-sm font-semibold ${status === v ? 'bg-ink text-paper' : 'hover:bg-paper'}`}>{l}</button>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(q.trim()); }}>
          <label htmlFor="chq" className="sr-only">Search challans</label>
          <input id="chq" className="field w-56" placeholder="Challan, roll no, name" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn" aria-label="Search"><Search className="h-4 w-4" /></button>
        </form>
      </div>
      <section className="panel">
        {loading && !data ? <div className="px-4"><Loading /></div> : error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div> : data.items.length === 0 ? <Empty title="No challans match" /> : (
          <div className="scroll-x"><table className="tbl">
            <thead><tr><th>Challan</th><th>Student</th><th className="text-right">Amount</th><th>Status</th><th>Paid</th><th>Code</th><th /></tr></thead>
            <tbody>{data.items.map((c) => (
              <tr key={c.id}><td className="mono font-bold">{c.challanNumber}</td><td><p className="font-semibold">{c.name}</p><p className="mono text-[11px] text-muted">{c.rollNumber}</p></td>
                <td className="mono text-right">{money(c.amount)}</td><td><Tag status={c.status} /> {c.isDefaulter && <Tag tone="bad">defaulter</Tag>}</td>
                <td className="mono text-xs">{fmtDateTime(c.paidAt)}</td><td className="mono text-xs">{c.verificationCode || '—'}</td>
                <td className="text-right">{c.status !== 'rejected' && <button className="btn btn-sm" disabled={busy === c.id} onClick={() => reject(c)}>Reject</button>}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      {data && <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />}
    </>
  );
}
