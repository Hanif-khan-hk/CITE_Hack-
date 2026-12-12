import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Printer } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useApi, PageHeader, Loading, ErrorState, Empty, Tag, useConfirm, fmtDateTime } from '../../components/ui';

export default function MyCourses() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi(async () => (await api.get('/registrations/my')).data);
  const [busy, setBusy] = useState(null);
  const [confirm, dialog] = useConfirm();

  const drop = async (r) => {
    const ok = await confirm({ title: `Drop ${r.course.code}?`, danger: true, confirm: 'Drop course',
      body: r.status === 'registered' ? 'Your seat goes straight to the first student on the waitlist. You would have to register again to get it back.' : 'You will lose your waitlist position.' });
    if (!ok) return;
    setBusy(r.id);
    try { const { data: res } = await api.delete(`/registrations/${r.id}`); toast.success(res.message); await reload(true); } catch (e) { toast.error(e.message); } finally { setBusy(null); }
  };

  if (loading) return <Loading label="Loading your courses" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const registered = data.items.filter((i) => i.status === 'registered');
  const waiting = data.items.filter((i) => i.status === 'waitlisted');

  return (
    <>
      {dialog}
      <PageHeader kicker="Registration slip" title="My courses" sub={data.window?.isOpen ? 'You can drop courses while the window is open.' : 'Window closed: your list is locked.'}>
        <button className="btn" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print slip</button>
      </PageHeader>

      <section className="panel">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink p-4">
          <div><p className="kicker">Student</p><p className="font-semibold">{user.name} · <span className="mono">{user.rollNumber}</span></p></div>
          <div className="text-right"><p className="kicker">Total credit hours</p><p className="font-display text-3xl font-extrabold">{data.totalCredits}<span className="text-base text-muted"> / {data.maxCredits}</span></p></div>
        </div>
        {registered.length ? (
          <div className="scroll-x"><table className="tbl">
            <thead><tr><th>Code</th><th>Title</th><th>Cr</th><th>Registered</th><th className="no-print text-right">Action</th></tr></thead>
            <tbody>{registered.map((r) => (
              <tr key={r.id}><td className="mono font-bold">{r.course.code}</td><td>{r.course.title}</td><td className="mono">{r.course.creditHours}</td>
                <td className="mono text-xs">{fmtDateTime(r.createdAt)}</td>
                <td className="no-print text-right"><button className="btn btn-sm" disabled={busy === r.id || !data.window?.isOpen} onClick={() => drop(r)}>{busy === r.id ? 'Dropping…' : 'Drop'}</button></td></tr>
            ))}</tbody>
          </table></div>
        ) : <Empty title="No registered courses"><Link to="/student/register" className="underline">Register for courses →</Link></Empty>}
      </section>

      {waiting.length > 0 && (
        <section className="panel mt-5">
          <h2 className="border-b-2 border-ink px-4 py-3 text-lg font-extrabold">Waitlists</h2>
          <ul className="divide-y divide-dashed divide-hair">
            {waiting.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="flap text-lg">#{r.waitlistPosition}</span>
                <div className="flex-1"><p className="mono font-bold">{r.course.code}</p><p className="text-sm text-muted">{r.course.title} · first seat that frees up is yours automatically</p></div>
                <Tag status="waitlisted" />
                <button className="btn btn-sm no-print" disabled={busy === r.id || !data.window?.isOpen} onClick={() => drop(r)}>Leave</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
