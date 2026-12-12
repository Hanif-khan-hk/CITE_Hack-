const results = require('express').Router(); // /api/results
const admin = require('express').Router(); // /api/admin
const { q, one } = require('../db');
const { auth, requireRole, grade, GRADES, toCsv } = require('../middleware');

const SCALE = GRADES.map((g, i) => ({ letter: g.grade, points: g.gradePoints, range: i === 0 ? `${g.minMarks}–100%` : `${g.minMarks}–${GRADES[i - 1].minMarks - 1}%` }));

// GPA engine. Results module reads only PUBLISHED graded marks; it never touches exam attempts directly.
// Per course: percentage = sum(marks)/sum(total) of its published exams -> grade points.
// Semester GPA = Σ(points × credit hours) / Σ(credit hours). CGPA = the same over every semester so far.
async function transcript(studentId) {
  // Imported history rows (dataset) have no exam: they carry course_id/total_marks and is_published themselves.
  const rows = await q(`SELECT r.id, r.marks, r.semester, r.published_at, COALESCE(e.title, 'Final (record)') AS exam, COALESCE(e.type, 'final') AS type,
      COALESCE(r.total_marks, e.total_marks) AS total_marks, c.id AS course_id, c.code, c.title AS course, c.credit_hours
    FROM results r LEFT JOIN exams e ON e.id = r.exam_id JOIN courses c ON c.id = COALESCE(r.course_id, e.course_id)
    WHERE r.student_id = $1 AND (CASE WHEN e.id IS NULL THEN r.is_published ELSE e.is_result_published END)
    ORDER BY r.semester, c.code, e.date NULLS FIRST`, [studentId]);
  const bySem = new Map();
  for (const r of rows) {
    if (!bySem.has(r.semester)) bySem.set(r.semester, { semester: r.semester, results: [], courses: new Map() });
    const s = bySem.get(r.semester);
    const pct = Math.round((r.marks / r.totalMarks) * 1000) / 10;
    s.results.push({ id: r.id, course: `${r.code} ${r.course}`, code: r.code, exam: r.exam, type: r.type, marks: r.marks, totalMarks: r.totalMarks, percentage: pct, grade: grade(pct).grade });
    const c = s.courses.get(r.courseId) || { code: r.code, credits: r.creditHours, marks: 0, total: 0 };
    c.marks += r.marks; c.total += r.totalMarks;
    s.courses.set(r.courseId, c);
  }
  let cumPts = 0; let cumCr = 0;
  const semesters = [...bySem.values()].map((s) => {
    let pts = 0; let cr = 0;
    const courses = [...s.courses.values()].map((c) => {
      const pct = (c.marks / c.total) * 100; const g = grade(pct);
      pts += g.points * c.credits; cr += c.credits;
      return { code: c.code, creditHours: c.credits, percentage: Math.round(pct * 10) / 10, grade: g.grade, points: g.points };
    });
    cumPts += pts; cumCr += cr;
    return { semester: s.semester, gpa: cr ? +(pts / cr).toFixed(2) : null, credits: cr, runningCgpa: cumCr ? +(cumPts / cumCr).toFixed(2) : null, courses, results: s.results };
  });
  return { semesters, cgpa: cumCr ? +(cumPts / cumCr).toFixed(2) : null, totalCredits: cumCr, scale: SCALE };
}

// A student can only ever read their own id from the JWT: there is no :studentId parameter to tamper with.
results.get('/my', auth, requireRole('student'), async (req, res) => res.json(await transcript(req.user.id)));
results.get('/cgpa', auth, requireRole('student'), async (req, res) => {
  const t = await transcript(req.user.id);
  const last = t.semesters[t.semesters.length - 1];
  res.json({ semesterGpa: last?.gpa ?? null, semester: last?.semester ?? null, cgpa: t.cgpa, bySemester: t.semesters.map(({ semester, gpa, runningCgpa }) => ({ semester, gpa, runningCgpa })) });
});

const A = [auth, requireRole('admin')];

admin.patch('/results/publish', ...A, async (req, res) => {
  const examId = Number(req.body?.examId) || 0;
  const e = await one('UPDATE exams SET is_result_published = TRUE WHERE id = $1 RETURNING id, title', [examId]);
  if (!e) return res.status(404).json({ error: 'Exam not found' });
  const { n } = await one('UPDATE results SET published_at = COALESCE(published_at, now()) WHERE exam_id = $1 RETURNING (SELECT COUNT(*)::int FROM results WHERE exam_id = $1) AS n', [examId]) || { n: 0 };
  res.json({ ok: true, message: `Results for ${e.title} published (${n} students)` });
});

// Per-exam result sheet with stats; ?format=csv downloads it
admin.get('/results/:examId', ...A, async (req, res) => {
  const examId = Number(req.params.examId) || 0;
  const exam = await one('SELECT e.id, e.title, e.total_marks, e.is_result_published, c.code FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.id = $1', [examId]);
  if (!exam) return res.status(404).json({ error: 'Exam not found' });
  const items = (await q(`SELECT r.id, u.roll_number, u.name, r.marks FROM results r JOIN users u ON u.id = r.student_id WHERE r.exam_id = $1 ORDER BY u.roll_number`, [examId]))
    .map((r) => { const pct = Math.round((r.marks / exam.totalMarks) * 1000) / 10; return { ...r, totalMarks: exam.totalMarks, percentage: pct, grade: grade(pct).grade }; });
  const marks = items.map((i) => i.marks);
  const stats = { count: items.length, average: marks.length ? +(marks.reduce((a, b) => a + b, 0) / marks.length).toFixed(2) : null, highest: marks.length ? Math.max(...marks) : null, lowest: marks.length ? Math.min(...marks) : null };
  if (req.query.format === 'csv') {
    res.set({ 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="results-${exam.code}-exam${exam.id}.csv"` });
    return res.send(toCsv(items.map(({ rollNumber, name, marks: m, totalMarks, percentage, grade: g }) => ({ rollNumber, name, marks: m, totalMarks, percentage, grade: g }))));
  }
  res.json({ exam, ...stats, items });
});

// Correct a mark. GPA/CGPA are always computed on read, so they update automatically.
admin.patch('/results/:id', ...A, async (req, res) => {
  const marks = Number(req.body?.marks);
  const r = await one('SELECT r.id, e.total_marks FROM results r JOIN exams e ON e.id = r.exam_id WHERE r.id = $1', [Number(req.params.id) || 0]);
  if (!r) return res.status(404).json({ error: 'Result not found' });
  if (!(marks >= 0 && marks <= r.totalMarks)) return res.status(400).json({ error: `Marks must be between 0 and ${r.totalMarks}` });
  await q('UPDATE results SET marks = $1, grade = $2 WHERE id = $3', [marks, grade((marks / r.totalMarks) * 100).grade, r.id]);
  res.json({ ok: true, message: 'Mark updated. GPA and CGPA recalculated.' });
});

// Enter / overwrite a mark for a written (non-MCQ) exam
admin.post('/results', ...A, async (req, res) => {
  const { examId, rollNumber, marks } = req.body || {};
  const exam = await one('SELECT e.id, e.total_marks, c.semester, c.id AS course_id FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.id = $1', [Number(examId) || 0]);
  const u = await one(`SELECT u.id FROM users u JOIN registrations r ON r.student_id = u.id AND r.status = 'registered' AND r.course_id = $2 WHERE u.roll_number = $1`, [String(rollNumber || '').toUpperCase(), exam?.courseId || 0]);
  if (!exam || !u) return res.status(404).json({ error: 'Exam not found or student not registered in this course' });
  if (!(Number(marks) >= 0 && Number(marks) <= exam.totalMarks)) return res.status(400).json({ error: `Marks must be between 0 and ${exam.totalMarks}` });
  await q(`INSERT INTO results (exam_id, student_id, marks, grade, semester) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (exam_id, student_id) DO UPDATE SET marks = EXCLUDED.marks, grade = EXCLUDED.grade`, [exam.id, u.id, Number(marks), grade((marks / exam.totalMarks) * 100).grade, exam.semester]);
  res.status(201).json({ ok: true, message: 'Mark saved' });
});

module.exports = { results, admin, SCALE };
