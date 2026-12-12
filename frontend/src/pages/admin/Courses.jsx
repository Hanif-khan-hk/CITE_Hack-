import { useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Search } from 'lucide-react';
import api from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty, Pager, SeatStrip } from '../../components/ui';

const LIMIT = 10;
const BLANK = { code: '', title: '', creditHours: 3, semester: 5, totalSeats: 30 };

function CourseForm({ initial, onDone, onCancel }) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const editing = !!initial.id;
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body = { ...f, creditHours: +f.creditHours, semester: +f.semester, totalSeats: +f.totalSeats };
      if (editing) await api.patch(`/admin/courses/${f.id}`, body); else await api.post('/admin/courses', body);
      toast.success(editing ? `${f.code} updated` : `${f.code.toUpperCase()} created`);
      onDone();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const field = (k, label, props = {}) => (
    <div><label className="label" htmlFor={`f-${k}`}>{label}</label><input id={`f-${k}`} className="field" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} /></div>
  );
  return (
    <form onSubmit={save} className="panel pop mb-6 p-5">
      <h2 className="mb-4 text-xl font-extrabold">{editing ? `Edit ${f.code}` : 'New course'}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {field('code', 'Code', { required: true, disabled: editing, className: 'field mono uppercase', placeholder: 'CS-410' })}
        <div className="lg:col-span-2">{field('title', 'Title', { required: true })}</div>
        {field('creditHours', 'Credit hours', { type: 'number', min: 1, max: 6 })}
        {field('semester', 'Semester', { type: 'number', min: 1, max: 8 })}
        {field('totalSeats', 'Total seats', { type: 'number', min: Math.max(1, initial.enrolledCount || 1) })}
      </div>
      {err && <p role="alert" className="tag-bad mt-3 rounded-md border-2 p-2 text-sm text-ink">{err}</p>}
      <div className="mt-4 flex gap-2"><button className="btn btn-signal" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export default function Courses() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const { data, loading, error, reload } = useApi(async () => (await api.get('/admin/courses', { params: { page, limit: LIMIT, search } })).data, [page, search]);

  return (
    <>
      <PageHeader kicker="Catalogue" title="Manage courses" sub="Seat counts can be raised any time, but never lowered below the students already registered.">
        <button className="btn btn-ink" onClick={() => setEditing(BLANK)}><Plus className="h-4 w-4" /> Add course</button>
      </PageHeader>
      {editing && <CourseForm key={editing.id || 'new'} initial={editing} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); reload(true); }} />}
      <form className="mb-4 flex max-w-sm gap-2" onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(q.trim()); }}>
        <label htmlFor="cq" className="sr-only">Search courses</label>
        <input id="cq" className="field" placeholder="Search code or title" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" aria-label="Search"><Search className="h-4 w-4" /></button>
      </form>
      <section className="panel">
        {loading && !data ? <div className="px-4"><Loading /></div> : error ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div> : data.items.length === 0 ? <Empty title="No courses" /> : (
          <div className="scroll-x"><table className="tbl">
            <thead><tr><th>Code</th><th>Title</th><th>Sem</th><th>Cr</th><th>Seats</th><th className="text-right">Taken</th><th className="text-right">Waitlist</th><th /></tr></thead>
            <tbody>{data.items.map((c) => (
              <tr key={c.id}><td className="mono font-bold">{c.code}</td><td>{c.title}</td><td className="mono">{c.semester}</td><td className="mono">{c.creditHours}</td>
                <td><SeatStrip total={c.totalSeats} taken={c.enrolledCount} /></td><td className="mono text-right">{c.enrolledCount}/{c.totalSeats}</td><td className="mono text-right">{c.waitlistCount}</td>
                <td className="text-right"><button className="btn btn-sm" onClick={() => { setEditing(c); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button></td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      {data && <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />}
    </>
  );
}
