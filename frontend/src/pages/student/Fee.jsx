import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Printer, Lock, CreditCard } from 'lucide-react';
import api from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Tag, Notice, money, fmtDate, fmtDateTime, useConfirm } from '../../components/ui';

const STEPS = ['Contacting bank (simulated)', 'Locking challan', 'Signing verification code'];

export default function Fee() {
  const { data: ch, loading, error, reload, setData } = useApi(async () => (await api.get('/fees/my-challan')).data);
  const [paying, setPaying] = useState(-1);
  const inFlight = useRef(false);
  const [confirm, dialog] = useConfirm();

  const pay = async () => {
    if (inFlight.current) return; // UI guard; the server is idempotent anyway
    const ok = await confirm({ title: `Pay ${money(ch.amount)}?`, body: 'This is a simulated payment — no real money moves. The challan is marked paid and a signed verification code is issued.', confirm: 'Pay now' });
    if (!ok) return;
    inFlight.current = true;
    try {
      for (let i = 0; i < STEPS.length; i++) { setPaying(i); await new Promise((r) => setTimeout(r, 450)); }
      const { data } = await api.post(`/fees/pay/${ch.id}`);
      toast.success(data.alreadyPaid ? 'Already paid — no duplicate payment was made.' : 'Payment received. Challan is now PAID.');
      await reload(true);
    } catch (e) { toast.error(e.message); } finally { setPaying(-1); inFlight.current = false; }
  };

  if (loading) return <Loading label="Loading challan" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const paid = ch.status === 'paid';
  const overdue = !paid && new Date(ch.dueDate) < new Date();

  return (
    <>
      {dialog}
      <PageHeader kicker="Fee module" title="Semester challan" sub="One challan per semester. Its number can never be reused, edited or paid twice.">
        {paid && <button className="btn" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</button>}
      </PageHeader>

      {ch.isDefaulter && <div className="mb-4"><Notice tone="bad" title="Fee defaulter flag on your account">Registration and exams stay blocked until the accounts office clears previous dues.</Notice></div>}
      {ch.status === 'rejected' && <div className="mb-4"><Notice tone="bad" title="This challan was rejected">Visit the accounts office with your bank receipt.</Notice></div>}

      <article className="ticket grid overflow-hidden md:grid-cols-[1fr_250px]" aria-label="Fee challan">
        <div className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="kicker">University fee challan · Semester {ch.semester}</p>
              <p className="mono mt-1 text-3xl font-bold tracking-tight">{ch.challanNumber}</p>
            </div>
            <Tag status={ch.status} />
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <div><dt className="kicker">Student</dt><dd className="font-semibold">{ch.studentName}</dd></div>
            <div><dt className="kicker">Roll number</dt><dd className="mono font-semibold">{ch.rollNumber}</dd></div>
            <div><dt className="kicker">Due date</dt><dd className={`font-semibold ${overdue ? 'text-bad' : ''}`}>{fmtDate(ch.dueDate)}{overdue && ' · overdue'}</dd></div>
            <div><dt className="kicker">{paid ? 'Paid at' : 'Status'}</dt><dd className="font-semibold">{paid ? fmtDateTime(ch.paidAt) : 'Awaiting payment'}</dd></div>
          </dl>
          <div className="mt-6 flex items-end justify-between border-t-2 border-dashed border-ink pt-4">
            <span className="kicker">Total payable</span>
            <span className="font-display text-4xl font-extrabold">{money(ch.amount)}</span>
          </div>
        </div>

        <div className="perf flex flex-col items-center justify-center gap-3 bg-paper p-6 text-center">
          {paid ? (
            <>
              <p className="kicker">Verification code</p>
              <p className="mono rounded border-2 border-ink bg-card px-3 py-1.5 text-lg font-bold tracking-widest">{ch.verificationCode}</p>
              {ch.qr && <img src={ch.qr} alt="QR code that opens the Verify Challan page for this challan" className="h-36 w-36 rounded border-2 border-ink bg-white p-1" />}
              <p className="text-[11px] text-muted">Scan to verify. The code is issued by the server at payment and checked against university records — a forged slip can’t carry a valid one.</p>
            </>
          ) : ch.status === 'generated' ? (
            <>
              <Lock className="h-8 w-8 text-muted" aria-hidden="true" />
              <p className="text-sm text-muted">Code is issued after payment.</p>
              <button className="btn btn-signal w-full" onClick={pay} disabled={paying >= 0}>
                <CreditCard className="h-4 w-4" /> {paying >= 0 ? 'Processing…' : 'Pay now'}
              </button>
              {paying >= 0 && (
                <ol className="w-full text-left text-xs" aria-live="polite">
                  {STEPS.map((s, i) => <li key={s} className={`mono ${i <= paying ? 'text-ink' : 'text-muted/50'}`}>{i < paying ? '✓' : i === paying ? '›' : '·'} {s}</li>)}
                </ol>
              )}
            </>
          ) : <p className="text-sm text-bad">Rejected by admin</p>}
        </div>
      </article>

      <div className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
        {[['Unique number', 'A UNIQUE index in the database means no two challans can ever share a number.'],
          ['Pay once, only once', 'Payment is one conditional update: WHERE status = generated. A double click or refresh finds nothing left to update.'],
          ['Fraud-proof code', 'Each paid challan gets a server-issued code (new payments are HMAC-signed). The public verifier flags wrong codes and unknown numbers instantly.']].map(([t, b]) => (
          <div key={t} className="panel-flat p-4"><p className="font-bold">{t}</p><p className="mt-1 text-muted">{b}</p></div>
        ))}
      </div>
    </>
  );
}
