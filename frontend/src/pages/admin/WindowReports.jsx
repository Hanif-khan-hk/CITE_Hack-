import { useState } from 'react';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import api, { downloadCsv } from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty, Tag, useConfirm, fmtDateTime } from '../../components/ui';

const local = (d) => (d ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');

export default function WindowReports() {
  const [sem, setSem] = useState(null); // one window per semester; null = server default
  const win = useApi(async () => (await api.get('/admin/window', { params: { semester: sem || undefined } })).data, [sem]);
  const courses = useApi(async () => (await api.get('/admin/courses', { params: { limit: 100 } })).data.items.filter((c) => !c.code.startsWith('RACE')));
  const [courseId, setCourseId] = useState('');
  const regs = useApi(async () => (await api.get('/admin/registrations', { params: { courseId: courseId || undefined } })).data, [courseId]);
  const [times, setTimes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, dialog] = useConfirm();

  const update = async (body, msg) => {
    setBusy(true);
    try { const { data } = await api.patch('/admin/window', { ...body, semester: win.data?.semester }); toast.success(msg || data.message); await win.reload(true); setTimes(null); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const toggle = async () => {
    const open = !win.data.openNow;
    if (await confirm({ title: open ? 'Open registration?' : 'Close registration?', danger: !open, confirm: open ? 'Open window' : 'Close window',
      body: open ? 'Students whose slot has started can register and drop immediately.' : 'All register and drop requests will be refused, including direct API calls.' })) update({ isOpen: open });
  };
  const csv = async () => {
    const code = courses.data?.find((c) => String(c.id) === String(courseId))?.code;
    try { await downloadCsv(`/admin/registrations?format=csv${courseId ? `&courseId=${courseId}` : ''}`, `registrations-${code || 'all'}.csv`); } catch (e) { toast.error(e.message); }
  };

  const w = win.data;
  const t = times || { startTime: local(w?.startTime), endTime: local(w?.endTime) };
  return (
    <>
      {dialog}
      <PageHeader kicker="Registration window" title="Window & reports" />
      {win.loading ? <Loading /> : win.error ? <ErrorState message={win.error} onRetry={win.reload} /> : (
        <section className={`panel overflow-hidden`}>
          <div className="flex flex-wrap gap-2 border-b-2 border-ink p-3" role="tablist" aria-label="Semester">
            {(w.all || []).map((x) => (
              <button key={x.semester} role="tab" aria-selected={x.semester === w.semester} className={`btn btn-sm ${x.semester === w.semester ? 'btn-ink' : ''}`}
                onClick={() => { setTimes(null); setSem(x.semester); }}>
                Sem {x.semester} <Tag tone={x.openNow ? 'ok' : 'bad'}>{x.openNow ? 'open' : 'closed'}</Tag>
              </button>
            ))}
          </div>
          <div className={`flex flex-wrap items-center justify-between gap-4 p-5 ${w.openNow ? 'bg-ok-soft' : 'bg-bad-soft'}`}>
            <div>
              <p className="kicker">Semester {w.semester} registration is</p>
              <p className="font-display text-5xl font-extrabold">{w.openNow ? 'OPEN' : 'CLOSED'}</p>
            </div>
            <button className={`btn ${w.openNow ? 'btn-signal' : 'btn-ink'} px-6 py-3 text-base`} disabled={busy} onClick={toggle}>{w.openNow ? 'Close registration' : 'Open registration'}</button>
          </div>
          <form className="grid gap-3 border-t-2 border-ink p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); update({ startTime: new Date(t.startTime).toISOString(), endTime: new Date(t.endTime).toISOString() }, 'Window times saved'); }}>
            <div><label className="label" htmlFor="ws">Opens</label><input id="ws" type="datetime-local" className="field" value={t.startTime} onChange={(e) => setTimes({ ...t, startTime: e.target.value })} /></div>
            <div><label className="label" htmlFor="we">Closes</label><input id="we" type="datetime-local" className="field" value={t.endTime} onChange={(e) => setTimes({ ...t, endTime: e.target.value })} /></div>
            <button className="btn" disabled={busy || !times}>Save times</button>
          </form>
        </section>
      )}

      <section className="panel mt-6">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink p-4">
          <div>
            <h2 className="text-lg font-extrabold">Registrations per course</h2>
            <label htmlFor="rc" className="sr-only">Course</label>
            <select id="rc" className="field mt-2 w-72 py-1.5" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">All courses</option>
              {courses.data?.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title} ({c.enrolledCount}/{c.totalSeats})</option>)}
            </select>
          </div>
          <button className="btn btn-ink" onClick={csv}><Download className="h-4 w-4" /> Export CSV</button>
        </div>
        {regs.loading && !regs.data ? <div className="px-4"><Loading /></div> : regs.error ? <div className="p-4"><ErrorState message={regs.error} onRetry={regs.reload} /></div> : regs.data.items.length === 0 ? <Empty title="No registrations yet" /> : (
          <div className="scroll-x max-h-[480px] overflow-y-auto"><table className="tbl">
            <thead className="sticky top-0 bg-card"><tr><th>Course</th><th>Roll no</th><th>Name</th><th>Status</th><th>When</th></tr></thead>
            <tbody>{regs.data.items.map((r) => (
              <tr key={r.id}><td className="mono font-bold">{r.code}</td><td className="mono">{r.rollNumber}</td><td>{r.name}</td><td><Tag status={r.status} /></td><td className="mono text-xs">{fmtDateTime(r.createdAt)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
        {regs.data && <p className="mono border-t-2 border-dashed border-hair px-4 py-2 text-xs text-muted">{regs.data.total} rows</p>}
      </section>
    </>
  );
}
