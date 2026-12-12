import { useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Send, Wand2, Trash2 } from 'lucide-react';
import api from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty, Tag, Notice, useConfirm, fmtDate } from '../../components/ui';

const SAMPLE = [
  ['Which HTML tag links a stylesheet?', ['<style>', '<link>', '<script>', '<meta>'], 1], ['CSS property for space inside a border?', ['margin', 'padding', 'gap', 'border-spacing'], 1],
  ['Which HTTP method is idempotent?', ['POST', 'PUT', 'PATCH', 'CONNECT'], 1], ['What does SQL JOIN do?', ['Deletes rows', 'Combines rows from tables', 'Creates index', 'Locks table'], 1],
  ['Default port for HTTPS?', ['80', '21', '443', '8080'], 2], ['React hook for side effects?', ['useState', 'useMemo', 'useEffect', 'useRef'], 2],
  ['Status code for "Forbidden"?', ['401', '403', '404', '409'], 1], ['Which is NOT a JS type?', ['undefined', 'symbol', 'float', 'bigint'], 2],
  ['ACID: the “I” stands for?', ['Integrity', 'Isolation', 'Index', 'Identity'], 1], ['bcrypt is used to…', ['Compress files', 'Hash passwords', 'Sign JWTs', 'Encrypt disks'], 1],
].map(([text, options, correct]) => ({ text, options, correct, marks: 1 }));

const inHours = (h) => new Date(Date.now() + h * 3600000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function ExamForm({ courses, onDone, onCancel }) {
  const [online, setOnline] = useState(false);
  const [f, setF] = useState({ courseId: '', title: '', type: 'midterm', date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10), startTime: '09:00', durationMinutes: 120, room: '', totalMarks: 50, opensAt: inHours(0), closesAt: inHours(2) });
  const [qs, setQs] = useState([]);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const body = { ...f, courseId: +f.courseId, durationMinutes: +f.durationMinutes, totalMarks: +f.totalMarks };
      if (online) Object.assign(body, { room: 'Online', questions: qs, opensAt: new Date(f.opensAt).toISOString(), closesAt: new Date(f.closesAt).toISOString(), date: f.opensAt.slice(0, 10), startTime: f.opensAt.slice(11, 16) });
      else { delete body.opensAt; delete body.closesAt; }
      await api.post('/admin/exams', body);
      toast.success('Exam created');
      onDone();
    } catch (x) { setErr(x.data?.clashes ? { msg: x.message, clashes: x.data.clashes } : { msg: x.message }); } finally { setBusy(false); }
  };
  const upd = (i, patch) => setQs(qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  return (
    <form onSubmit={save} className="panel pop mb-6 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold">New exam entry</h2>
        <div className="flex rounded-md border-2 border-ink p-0.5 text-sm font-semibold">
          {[[false, 'Date sheet (written)'], [true, 'Online MCQ']].map(([v, l]) => <button type="button" key={l} onClick={() => setOnline(v)} className={`rounded px-3 py-1 ${online === v ? 'bg-ink text-paper' : ''}`}>{l}</button>)}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className="label" htmlFor="ec">Course</label><select id="ec" className="field" required value={f.courseId} onChange={set('courseId')}><option value="">Choose…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></div>
        <div><label className="label" htmlFor="et">Title</label><input id="et" className="field" required value={f.title} onChange={set('title')} placeholder="CS-304 Final" /></div>
        <div><label className="label" htmlFor="ety">Type</label><select id="ety" className="field" value={f.type} onChange={set('type')}><option value="midterm">Midterm</option><option value="final">Final</option></select></div>
        <div><label className="label" htmlFor="ed">Duration (min)</label><input id="ed" type="number" min="5" className="field" value={f.durationMinutes} onChange={set('durationMinutes')} /></div>
        {online ? (
          <>
            <div><label className="label" htmlFor="eo">Opens</label><input id="eo" type="datetime-local" className="field" value={f.opensAt} onChange={set('opensAt')} /></div>
            <div><label className="label" htmlFor="ecl">Closes</label><input id="ecl" type="datetime-local" className="field" value={f.closesAt} onChange={set('closesAt')} /></div>
          </>
        ) : (
          <>
            <div><label className="label" htmlFor="edt">Date</label><input id="edt" type="date" className="field" required value={f.date} onChange={set('date')} /></div>
            <div><label className="label" htmlFor="est">Start time</label><input id="est" type="time" className="field" required value={f.startTime} onChange={set('startTime')} /></div>
            <div><label className="label" htmlFor="er">Room / hall</label><input id="er" className="field mono" required value={f.room} onChange={set('room')} placeholder="A-103" /></div>
            <div><label className="label" htmlFor="em">Total marks</label><input id="em" type="number" min="1" className="field" value={f.totalMarks} onChange={set('totalMarks')} /></div>
          </>
        )}
      </div>

      {online && (
        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Questions <span className={`mono text-xs ${qs.length >= 10 ? 'text-ok' : 'text-bad'}`}>({qs.length}/10 minimum)</span></p>
            <div className="flex gap-2">
              <button type="button" className="btn btn-sm" onClick={() => setQs(SAMPLE)}><Wand2 className="h-3.5 w-3.5" /> Fill 10 sample</button>
              <button type="button" className="btn btn-sm" onClick={() => setQs([...qs, { text: '', options: ['', '', '', ''], correct: 0, marks: 1 }])}><Plus className="h-3.5 w-3.5" /> Question</button>
            </div>
          </div>
          <ol className="grid max-h-96 gap-2 overflow-y-auto">
            {qs.map((q, i) => (
              <li key={i} className="panel-flat grid gap-2 p-3 sm:grid-cols-[1fr_auto]">
                <div className="grid gap-2">
                  <input className="field py-1.5" required placeholder={`Question ${i + 1}`} value={q.text} onChange={(e) => upd(i, { text: e.target.value })} aria-label={`Question ${i + 1} text`} />
                  <div className="grid gap-2 sm:grid-cols-4">
                    {q.options.map((o, oi) => (
                      <label key={oi} className={`flex items-center gap-1.5 rounded border-2 px-2 ${q.correct === oi ? 'border-ok bg-ok-soft' : 'border-hair'}`}>
                        <input type="radio" name={`c${i}`} checked={q.correct === oi} onChange={() => upd(i, { correct: oi })} aria-label={`Mark option ${oi + 1} correct`} />
                        <input className="w-full bg-transparent py-1 text-sm outline-none" required value={o} placeholder={`Option ${'ABCD'[oi]}`} onChange={(e) => upd(i, { options: q.options.map((x, xi) => (xi === oi ? e.target.value : x)) })} />
                      </label>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 sm:flex-col">
                  <input type="number" min="1" className="field w-16 py-1" value={q.marks} onChange={(e) => upd(i, { marks: +e.target.value })} aria-label="Marks" />
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setQs(qs.filter((_, j) => j !== i))} aria-label="Remove question"><Trash2 className="h-4 w-4" /></button>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {err && <div className="mt-4"><Notice tone="bad" title={err.msg}>{err.clashes && <ul className="list-disc pl-5">{err.clashes.map((c, i) => <li key={i}>{c.message}</li>)}</ul>}</Notice></div>}
      <div className="mt-4 flex gap-2"><button className="btn btn-signal" disabled={busy}>{busy ? 'Checking clashes…' : 'Create exam'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function EditRow({ e, onDone }) {
  const [f, setF] = useState({ date: e.date, startTime: e.startTime, room: e.room });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { const { data } = await api.patch(`/admin/exams/${e.id}`, f); toast.success(data.revised ? 'Saved — marked REVISED and affected students notified' : 'Saved'); onDone(); } catch (x) { toast.error(x.message, { duration: 6000 }); } finally { setBusy(false); }
  };
  return (
    <tr className="bg-paper"><td colSpan={7}>
      <div className="flex flex-wrap items-end gap-2 py-1">
        <input type="date" className="field w-40 py-1" value={f.date} onChange={(x) => setF({ ...f, date: x.target.value })} aria-label="Date" />
        <input type="time" className="field w-28 py-1" value={f.startTime} onChange={(x) => setF({ ...f, startTime: x.target.value })} aria-label="Start time" />
        <input className="field mono w-28 py-1" value={f.room} onChange={(x) => setF({ ...f, room: x.target.value })} aria-label="Room" />
        <button className="btn btn-sm btn-ink" disabled={busy} onClick={save}>{busy ? 'Checking…' : 'Save'}</button>
        <button className="btn btn-sm" onClick={onDone}>Cancel</button>
      </div>
    </td></tr>
  );
}

export default function Exams() {
  const exams = useApi(async () => (await api.get('/admin/exams')).data.items);
  const courses = useApi(async () => (await api.get('/admin/courses', { params: { limit: 100 } })).data.items.filter((c) => !c.code.startsWith('RACE')));
  const [adding, setAdding] = useState(false);
  const [editId, setEditId] = useState(null);
  const [clashes, setClashes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, dialog] = useConfirm();

  const publish = async () => {
    if (!(await confirm({ title: 'Publish the date sheet?', body: 'A clash check runs first. After publishing, every change marks the entry Revised and notifies affected students.', confirm: 'Run check & publish' }))) return;
    setBusy(true); setClashes(null);
    try { const { data } = await api.patch('/admin/datesheet/publish'); toast.success(data.message); exams.reload(true); } catch (e) { setClashes(e.data?.clashes || []); toast.error(e.message); } finally { setBusy(false); }
  };

  if (exams.loading) return <Loading label="Loading exams" />;
  if (exams.error) return <ErrorState message={exams.error} onRetry={exams.reload} />;
  const current = exams.data.filter((e) => !e.isResultPublished || e.questionCount > 0);
  const written = current.filter((e) => e.room !== 'Online');
  const online = exams.data.filter((e) => e.room === 'Online');
  const published = written.some((e) => e.isDateSheetPublished && e.semester === 5);
  const clashIds = new Set((clashes || []).flatMap((c) => [c.examId, c.withId]));

  return (
    <>
      {dialog}
      <PageHeader kicker="Exams office" title="Exams & date sheet" sub="Clash detection rejects a room booked twice at overlapping times, and two exams at the same time for the same group of students.">
        <button className="btn" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> New exam</button>
        <button className="btn btn-ink" onClick={publish} disabled={busy}><Send className="h-4 w-4" /> {published ? 'Re-check & publish' : 'Publish date sheet'}</button>
      </PageHeader>
      {adding && <ExamForm courses={courses.data || []} onCancel={() => setAdding(false)} onDone={() => { setAdding(false); exams.reload(true); }} />}
      {clashes?.length > 0 && <div className="mb-4"><Notice tone="bad" title={`${clashes.length} clash(es) block publishing`}><ul className="list-disc pl-5">{clashes.map((c, i) => <li key={i}><b>{c.exam}</b>: {c.message}</li>)}</ul><p className="mt-1">Click <b>Edit</b> on a highlighted row to move it.</p></Notice></div>}

      <section className="panel">
        <div className="flex items-center justify-between border-b-2 border-ink px-4 py-3"><h2 className="text-lg font-extrabold">Date sheet</h2>{published ? <Tag status="published" /> : <Tag status="draft">Draft · hidden from students</Tag>}</div>
        {written.length === 0 ? <Empty title="No exams scheduled" /> : (
          <div className="scroll-x"><table className="tbl">
            <thead><tr><th>Date</th><th>Time</th><th>Course</th><th>Type</th><th>Room</th><th>Status</th><th /></tr></thead>
            <tbody>{written.map((e) => (editId === e.id ? <EditRow key={e.id} e={e} onDone={() => { setEditId(null); setClashes(null); exams.reload(true); }} /> : (
              <tr key={e.id} className={clashIds.has(e.id) ? 'bg-bad-soft' : ''}>
                <td className="font-semibold">{fmtDate(e.date)}</td><td className="mono">{e.startTime} · {e.durationMinutes}m</td>
                <td><span className="mono font-bold">{e.code}</span> <span className="text-muted">{e.courseTitle}</span></td><td className="capitalize">{e.type}</td><td className="mono font-bold">{e.room}</td>
                <td className="space-x-1">{e.isDateSheetPublished ? <Tag status="published" /> : <Tag status="draft" />}{e.revised && <Tag status="revised" />}</td>
                <td className="text-right"><button className="btn btn-sm" onClick={() => setEditId(e.id)}>Edit</button></td>
              </tr>
            )))}</tbody>
          </table></div>
        )}
      </section>

      <section className="panel mt-6">
        <h2 className="border-b-2 border-ink px-4 py-3 text-lg font-extrabold">Online MCQ exams</h2>
        {online.length === 0 ? <Empty title="No online exams" /> : (
          <ul className="divide-y divide-dashed divide-hair">{online.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="flex-1"><p className="font-semibold">{e.title}</p><p className="mono text-xs text-muted">{e.questionCount} questions · {e.totalMarks} marks · {e.durationMinutes} min · {new Date(e.opensAt).toLocaleString()} → {new Date(e.closesAt).toLocaleString()}</p></div>
              {new Date() >= new Date(e.opensAt) && new Date() <= new Date(e.closesAt) ? <Tag status="open">Open now</Tag> : <Tag status="closed">Window closed</Tag>}
              {e.isResultPublished && <Tag status="published">Results out</Tag>}
            </li>
          ))}</ul>
        )}
      </section>
    </>
  );
}
