import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ScanLine } from 'lucide-react';
import api from '../../api';
import { Brand } from '../../components/Layout';
import { money, fmtDateTime } from '../../components/ui';

const LOOK = {
  GENUINE_PAID: ['text-ok', 'Genuine · Paid', 'var(--color-ok)'],
  UNPAID: ['text-warn', 'Not paid', 'var(--color-warn)'],
  REJECTED: ['text-bad', 'Rejected', 'var(--color-bad)'],
  INVALID_CODE: ['text-bad', 'Invalid code / Fake', 'var(--color-bad)'],
  NOT_FOUND: ['text-bad', 'Not found / Fake', 'var(--color-bad)'],
};

export default function VerifyChallan() {
  const [params] = useSearchParams();
  const [number, setNumber] = useState(params.get('n') || '');
  const [code, setCode] = useState(params.get('c') || '');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const check = useCallback(async (n, c) => {
    if (!n.trim()) { setError('Enter the challan number printed on the slip.'); return; }
    setLoading(true); setError(''); setResult(null);
    try {
      const { data } = await api.get(`/fees/verify/${encodeURIComponent(n.trim().toUpperCase())}`, { params: { code: c.trim() } });
      setResult(data);
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, []);

  // Scanning the QR on a paid challan lands here with both values filled -> verify immediately
  useEffect(() => { if (params.get('n')) check(params.get('n'), params.get('c') || ''); }, [params, check]);

  const look = result && LOOK[result.result];
  return (
    <div className="min-h-screen">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <div className="flex items-center justify-between">
          <Link to="/"><Brand /></Link>
          <Link to="/login" className="flex items-center gap-1 text-sm font-semibold"><ArrowLeft className="h-4 w-4" /> Portal</Link>
        </div>

        <p className="kicker mt-10">Public · no sign-in needed</p>
        <h1 className="mt-1 text-4xl font-extrabold">Is this challan real?</h1>
        <p className="mt-2 max-w-xl text-sm text-muted">
          Bank staff, the accounts office or a student can check any challan. The verification code is a cryptographic signature
          of the challan number, student, amount and payment time — a photocopied or edited slip fails this check.
        </p>

        <form className="panel mt-6 grid gap-4 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); check(number, code); }}>
          <div>
            <label htmlFor="n" className="label">Challan number</label>
            <input id="n" className="field mono uppercase" placeholder="CH-2026-1001" value={number} onChange={(e) => setNumber(e.target.value)} />
          </div>
          <div>
            <label htmlFor="c" className="label">Verification code</label>
            <input id="c" className="field mono uppercase" placeholder="10 characters" value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <button className="btn btn-signal" disabled={loading}><ScanLine className="h-4 w-4" /> {loading ? 'Checking…' : 'Verify'}</button>
        </form>

        {error && <p role="alert" className="tag-bad mt-4 rounded-md border-2 p-3 text-sm text-ink">{error}</p>}

        {result && (
          <section aria-live="polite" className="panel pop mt-6 overflow-hidden" style={{ boxShadow: `6px 6px 0 ${look[2]}`, borderColor: look[2] }}>
            <div className="flex flex-wrap items-center justify-between gap-4 p-6">
              <div>
                <p className="kicker">Verdict</p>
                <p className={`stamp mt-3 ${look[0]}`}>{look[1]}</p>
              </div>
              <p className="max-w-xs text-sm">{result.message}</p>
            </div>
            {result.challanNumber && (
              <dl className="grid grid-cols-2 gap-4 border-t-2 border-dashed border-ink bg-paper p-6 text-sm sm:grid-cols-4">
                <div><dt className="kicker">Challan</dt><dd className="mono font-bold">{result.challanNumber}</dd></div>
                <div><dt className="kicker">Student</dt><dd className="font-semibold">{result.studentName}</dd><dd className="mono text-xs">{result.rollNumber}</dd></div>
                <div><dt className="kicker">Amount</dt><dd className="font-semibold">{money(result.amount)}</dd></div>
                <div><dt className="kicker">{result.paidAt ? 'Paid at' : 'Semester'}</dt><dd className="font-semibold">{result.paidAt ? fmtDateTime(result.paidAt) : result.semester}</dd></div>
              </dl>
            )}
          </section>
        )}

        <div className="mt-10 grid gap-3 text-xs text-muted sm:grid-cols-3">
          <p><b className="text-ink">Try:</b> a seeded paid challan from the student portal (scan its QR).</p>
          <p><b className="text-ink">Fake:</b> <span className="mono">CH-2026-9999</span> → “Invalid”.</p>
          <p><b className="text-ink">Tampered:</b> a real number with a wrong code → “Invalid”.</p>
        </div>
      </div>
    </div>
  );
}
