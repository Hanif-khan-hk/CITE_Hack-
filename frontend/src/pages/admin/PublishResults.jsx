import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, Send } from 'lucide-react';
import api, { downloadCsv } from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty, Stat, Tag, useConfirm } from '../../components/ui';

function MarkCell({ r, total, onSaved }) {
  const [v, setV] = useState(r.marks);
  const [busy, setBusy] = useState(false);
  useEffect(() => setV(r.marks), [r.marks]);
  const save = async () => {
    if (Number(v) === Number(r.marks)) return;
    setBusy(true);
    try { const { data } = await api.patch(`/admin/results/${r.id}`, { marks: Number(v) }); toast.success(data.message); onSaved(); } catch (e) { toast.error(e.message); setV(r.marks); } finally { setBusy(false); }
  };
  return (
    <span className="inline-flex items-center gap-1">
      <input type="number" min="0" max={total} step="0.5" className="field mono w-20 py-1 text-right" value={v} disabled={busy} aria-label={`Marks for ${r.rollNumber}`}
        onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      <span className="mono text-xs text-muted">/{total}</span>
    </span>
  );
}

export default function PublishResults() {
  const exams = useApi(async () => (await api.get('/admin/exams')).data.items);
  const [examId, setExamId] = useState('');
  const sheet = useApi(async () => (examId ? (await api.get(`/admin/results/${examId}`)).data : null), [examId]);
  const [confirm, dialog] = useConfirm();
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!examId && exams.data?.length) setExamId(String((exams.data.find((e) => e.questionCount > 0) || exams.data[0]).id)); }, [exams.data, examId]);

  const publish = async () => {
    if (!(await confirm({ title: `Publish results for ${sheet.data.exam.title}?`, body: 'Students will see their marks and grades, and their GPA/CGPA updates immediately.', confirm: 'Publish results' }))) return;
    setBusy(true);
    try { const { data } = await api.patch('/admin/results/publish', { examId: Number(examId) }); toast.success(data.message); sheet.reload(true); exams.reload(true); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  if (exams.loading) return <Loading label="Loading exams" />;
  if (exams.error) return <ErrorState message={exams.error} onRetry={exams.reload} />;
  const d = sheet.data;

  return (
    <>
      {dialog}
      <PageHeader kicker="Results module" title="Publish results" sub="Marks come from graded exam attempts. They stay hidden until you publish; corrections recalculate GPA and CGPA instantly.">
        {d && <button className="btn" onClick={() => downloadCsv(`/admin/results/${examId}?format=csv`, `results-${d.exam.code}.csv`).catch((e) => toast.error(e.message))}><Download className="h-4 w-4" /> CSV</button>}
        {d && !d.exam.isResultPublished && <button className="btn btn-signal" disabled={busy || !d.count} onClick={publish}><Send className="h-4 w-4" /> Publish</button>}
      </PageHeader>

      <label htmlFor="ex" className="label">Exam</label>
      <select id="ex" className="field mb-6 max-w-lg" value={examId} onChange={(e) => setExamId(e.target.value)}>
        {exams.data.map((e) => <option key={e.id} value={e.id}>{e.code} · {e.title}{e.isResultPublished ? ' (published)' : ''}</option>)}
      </select>

      {sheet.loading ? <Loading /> : sheet.error ? <ErrorState message={sheet.error} onRetry={sheet.reload} /> : d && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Students graded" value={d.count} />
            <Stat label="Average" value={d.average ?? '—'} hint={`out of ${d.exam.totalMarks}`} />
            <Stat label="Highest" value={d.highest ?? '—'} tone="ok" />
            <Stat label="Lowest" value={d.lowest ?? '—'} tone="signal" />
          </div>
          <section className="panel mt-6">
            <div className="flex items-center justify-between border-b-2 border-ink px-4 py-3"><h2 className="text-lg font-extrabold">{d.exam.title}</h2>{d.exam.isResultPublished ? <Tag status="published" /> : <Tag status="draft">Hidden from students</Tag>}</div>
            {d.items.length === 0 ? <Empty title="No graded attempts yet">MCQ results appear here automatically when students submit.</Empty> : (
              <div className="scroll-x"><table className="tbl">
                <thead><tr><th>Roll no</th><th>Name</th><th>Marks</th><th className="text-right">%</th><th className="text-right">Grade</th></tr></thead>
                <tbody>{d.items.map((r) => (
                  <tr key={r.id}><td className="mono font-bold">{r.rollNumber}</td><td>{r.name}</td><td><MarkCell r={r} total={d.exam.totalMarks} onSaved={() => sheet.reload(true)} /></td>
                    <td className="mono text-right">{r.percentage}</td><td className="text-right"><span className="flap">{r.grade}</span></td></tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        </>
      )}
    </>
  );
}
