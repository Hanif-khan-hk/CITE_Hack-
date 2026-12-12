import api from '../../api';
import { useApi, PageHeader, Loading, ErrorState, Empty } from '../../components/ui';

export default function Results() {
  const { data, loading, error, reload } = useApi(async () => (await api.get('/results/my')).data);
  if (loading) return <Loading label="Calculating GPA" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <>
      <PageHeader kicker="Transcript" title="Results & CGPA" sub="Only exams the admin has published are counted. GPA is weighted by credit hours and recalculates automatically when a mark is corrected." />

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="grid gap-5">
          {data.semesters.length === 0 && <div className="panel"><Empty title="No published results yet">Results appear here once the admin publishes them.</Empty></div>}
          {[...data.semesters].reverse().map((s) => (
            <section key={s.semester} className="panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-paper px-4 py-3">
                <h2 className="text-xl font-extrabold">Semester {s.semester}</h2>
                <div className="flex gap-5 text-right">
                  <div><p className="kicker">GPA</p><p className="font-display text-2xl font-extrabold">{s.gpa?.toFixed(2)}</p></div>
                  <div><p className="kicker">Running CGPA</p><p className="font-display text-2xl font-extrabold text-signal">{s.runningCgpa?.toFixed(2)}</p></div>
                </div>
              </div>
              <div className="scroll-x"><table className="tbl">
                <thead><tr><th>Course</th><th>Exam</th><th className="text-right">Marks</th><th className="text-right">%</th><th className="text-right">Grade</th></tr></thead>
                <tbody>{s.results.map((r) => (
                  <tr key={r.id}><td><span className="mono font-bold">{r.code}</span> <span className="text-muted">{r.course.replace(r.code, '')}</span></td><td>{r.exam}</td>
                    <td className="mono text-right">{r.marks}/{r.totalMarks}</td><td className="mono text-right">{r.percentage}</td><td className="text-right"><span className="flap">{r.grade}</span></td></tr>
                ))}</tbody>
              </table></div>
              <p className="mono border-t-2 border-dashed border-hair px-4 py-2 text-[11px] text-muted">
                Course grades: {s.courses.map((c) => `${c.code} ${c.grade} (${c.points.toFixed(1)} × ${c.creditHours}cr)`).join(' · ')}
              </p>
            </section>
          ))}
        </div>

        <aside className="grid h-fit gap-5">
          <div className="panel bg-ink p-5 text-paper" style={{ boxShadow: '4px 4px 0 var(--color-signal)' }}>
            <p className="kicker text-paper/60">Cumulative GPA</p>
            <p className="font-display text-6xl font-extrabold">{data.cgpa?.toFixed(2) ?? '—'}</p>
            <p className="mono text-xs text-paper/60">{data.totalCredits} credit hours counted</p>
          </div>
          <div className="panel">
            <h2 className="border-b-2 border-ink px-4 py-3 font-extrabold">Grading scale</h2>
            <table className="tbl"><thead><tr><th>Grade</th><th>Range</th><th className="text-right">Points</th></tr></thead>
              <tbody>{data.scale.map((g) => <tr key={g.letter}><td className="mono font-bold">{g.letter}</td><td className="mono text-xs">{g.range}</td><td className="mono text-right">{g.points.toFixed(1)}</td></tr>)}</tbody></table>
            <p className="px-4 pb-3 text-[11px] text-muted">GPA = Σ(points × credit hours) ÷ Σ credit hours</p>
          </div>
        </aside>
      </div>
    </>
  );
}
