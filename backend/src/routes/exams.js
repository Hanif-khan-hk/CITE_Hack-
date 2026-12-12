const exams = require('express').Router(); // /api/exams (student)
const admin = require('express').Router(); // /api/admin (exam + date sheet management)
const { q, one, tx } = require('../db');
const { auth, requireRole, grade } = require('../middleware');
const { notify, currentChallan } = require('../services');

const GRACE_MS = 5000; // network grace for the client's own auto-submit at 00:00

const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const overlaps = (a, b) => a.date === b.date && toMin(a.startTime) < toMin(b.startTime) + b.durationMinutes && toMin(b.startTime) < toMin(a.startTime) + a.durationMinutes;

// Clash detection. Two kinds:
//  1. room clash: same room, same date, overlapping time (online exams are exempt)
//  2. student clash: overlapping time and the two courses share a semester or at least one registered student
async function findClashes(candidate, all) {
  const clashes = [];
  const shared = async (a, b) => (await one(`SELECT COUNT(*)::int n FROM registrations x JOIN registrations y ON x.student_id = y.student_id
    WHERE x.course_id = $1 AND y.course_id = $2 AND x.status = 'registered' AND y.status = 'registered'`, [a, b])).n;
  for (const other of all) {
    if (other.id === candidate.id || !overlaps(candidate, other)) continue;
    if (candidate.room.toLowerCase() !== 'online' && candidate.room.toLowerCase() === other.room.toLowerCase()) {
      clashes.push({ type: 'room', with: other.title, examId: other.id, message: `Room ${other.room} is already booked for ${other.title} at ${other.startTime.slice(0, 5)} on ${other.date}` });
    } else if (candidate.courseId !== other.courseId) {
      const n = (candidate.semester && candidate.semester === other.semester) ? -1 : await shared(candidate.courseId, other.courseId);
      if (n) clashes.push({ type: 'students', with: other.title, examId: other.id, message: `${n > 0 ? `${n} students` : 'Students of the same semester'} would have ${other.title} at the same time` });
    }
  }
  return clashes;
}

const examRows = () => q(`SELECT e.id, e.course_id, e.title, e.type, e.date, to_char(e.start_time,'HH24:MI') AS start_time, e.duration_minutes, e.room, e.total_marks,
    e.opens_at, e.closes_at, e.is_date_sheet_published, e.is_result_published, e.revised, jsonb_array_length(e.questions) AS question_count,
    c.code, c.title AS course_title, c.semester
  FROM exams e JOIN courses c ON c.id = e.course_id ORDER BY e.date, e.start_time`);

// ---------------- Student ----------------
exams.get('/datesheet/my', auth, requireRole('student'), async (req, res) => {
  const ch = await currentChallan(req.user.id);
  const u = await one('SELECT is_defaulter FROM users WHERE id = $1', [req.user.id]);
  const feeBlocked = !ch || ch.status !== 'paid' || u.isDefaulter;
  const items = await q(`SELECT e.id AS exam_id, c.code, c.title AS course, e.type, e.date, to_char(e.start_time,'HH24:MI') AS start_time, e.duration_minutes, e.room, e.revised
    FROM exams e JOIN courses c ON c.id = e.course_id
    JOIN registrations r ON r.course_id = c.id AND r.student_id = $1 AND r.status = 'registered'
    WHERE e.is_date_sheet_published AND e.room <> 'Online' ORDER BY e.date, e.start_time`, [req.user.id]);
  const published = !!(await one(`SELECT 1 FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.is_date_sheet_published AND c.semester = $1 LIMIT 1`, [req.user.semester]));
  res.json({ published, feeBlocked, items });
});

// Exams the student can see on the "Take exam" list, with the reason when not allowed
exams.get('/available', auth, requireRole('student'), async (req, res) => {
  const ch = await currentChallan(req.user.id);
  const feePaid = ch?.status === 'paid';
  const rows = await q(`SELECT e.id, e.title, e.duration_minutes, e.total_marks, e.opens_at, e.closes_at, jsonb_array_length(e.questions) AS question_count, c.code,
      a.status AS attempt_status, a.score
    FROM exams e JOIN courses c ON c.id = e.course_id
    JOIN registrations r ON r.course_id = c.id AND r.student_id = $1 AND r.status = 'registered'
    LEFT JOIN exam_attempts a ON a.exam_id = e.id AND a.student_id = $1
    WHERE jsonb_array_length(e.questions) > 0 ORDER BY e.opens_at`, [req.user.id]);
  const now = new Date();
  res.json({ items: rows.map(({ score, ...r }) => {
    const open = r.opensAt && now >= new Date(r.opensAt) && now <= new Date(r.closesAt);
    let blockedReason = null;
    if (!feePaid) blockedReason = 'Exam entry blocked: fee unpaid';
    else if (r.attemptStatus && r.attemptStatus !== 'in_progress') blockedReason = 'Already submitted';
    else if (!open) blockedReason = now < new Date(r.opensAt) ? 'Not open yet' : 'Window closed';
    return { ...r, canTake: !blockedReason, blockedReason };
  }) });
});

async function finalize(attempt, exam, status, client) {
  const qs = exam.questions;
  let score = 0;
  for (const qn of qs) if (attempt.answers[qn.id] === qn.correct) score += qn.marks;
  const saved = await one(`UPDATE exam_attempts SET status = $1, submitted_at = now(), score = $2 WHERE id = $3 AND status = 'in_progress' RETURNING *`,
    [status, score, attempt.id], client);
  if (saved) {
    const sem = (await one('SELECT semester FROM courses WHERE id = $1', [exam.courseId], client)).semester;
    // Feed the Results module: one row per graded attempt (stays hidden until admin publishes)
    await q(`INSERT INTO results (exam_id, student_id, marks, grade, semester) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (exam_id, student_id) DO UPDATE SET marks = EXCLUDED.marks, grade = EXCLUDED.grade`,
    [exam.id, attempt.studentId, score, grade((score / exam.totalMarks) * 100).grade, sem], client);
  }
  return saved || attempt;
}

// Start (or resume) an attempt. The server stores startedAt + deadline, so refresh never resets the timer.
// Questions are sent WITHOUT the "correct" field.
exams.post('/:id/start', auth, requireRole('student'), async (req, res) => {
  const examId = Number(req.params.id) || 0;
  const out = await tx(async (c) => {
    const exam = await one('SELECT * FROM exams WHERE id = $1', [examId], c);
    if (!exam || !exam.questions.length) return [404, { error: 'Exam not found' }];
    const reg = await one(`SELECT 1 FROM registrations WHERE student_id = $1 AND course_id = $2 AND status = 'registered'`, [req.user.id, exam.courseId], c);
    if (!reg) return [403, { error: 'You are not registered in this course, so you cannot take this exam' }];
    const ch = await currentChallan(req.user.id, c);
    if (!ch || ch.status !== 'paid') return [403, { error: 'Exam entry blocked: fee unpaid' }];
    const now = new Date();
    let attempt = await one('SELECT * FROM exam_attempts WHERE exam_id = $1 AND student_id = $2 FOR UPDATE', [examId, req.user.id], c);
    if (attempt && attempt.status === 'in_progress' && now > new Date(attempt.deadline)) attempt = await finalize(attempt, exam, 'auto_submitted', c);
    if (attempt && attempt.status !== 'in_progress') return [409, { error: 'You have already submitted this exam', status: attempt.status }];
    if (!attempt) {
      if (now < new Date(exam.opensAt)) return [403, { error: `Exam opens at ${new Date(exam.opensAt).toLocaleString()}` }];
      if (now > new Date(exam.closesAt)) return [403, { error: 'Exam window has closed' }];
      const deadline = new Date(Math.min(now.getTime() + exam.durationMinutes * 60000, new Date(exam.closesAt).getTime()));
      attempt = await one(`INSERT INTO exam_attempts (exam_id, student_id, started_at, deadline, status) VALUES ($1,$2,$3,$4,'in_progress') RETURNING *`,
        [examId, req.user.id, now, deadline], c);
    }
    return [200, {
      attemptId: attempt.id, examId, title: exam.title, startedAt: attempt.startedAt, deadline: attempt.deadline, serverNow: now,
      totalMarks: exam.totalMarks, answers: attempt.answers,
      questions: exam.questions.map(({ id, text, options, marks }) => ({ id, text, options, marks })),
    }];
  });
  res.status(out[0]).json(out[1]);
});

// Autosave each answer as the student goes
exams.patch('/:id/answers', auth, requireRole('student'), async (req, res) => {
  const { questionId, option } = req.body || {};
  if (!Number.isInteger(Number(questionId)) || !Number.isInteger(Number(option))) return res.status(400).json({ error: 'Send { questionId, option } as integers' });
  const a = await one(`UPDATE exam_attempts SET answers = answers || jsonb_build_object($1::text, $2::int)
    WHERE exam_id = $3 AND student_id = $4 AND status = 'in_progress' AND deadline > now() RETURNING id`,
  [String(questionId), Number(option), Number(req.params.id) || 0, req.user.id]);
  if (!a) return res.status(403).json({ error: 'Time is over or the exam is already submitted. Your saved answers were kept.' });
  res.json({ ok: true, savedAt: new Date() });
});

exams.post('/:id/submit', auth, requireRole('student'), async (req, res) => {
  const examId = Number(req.params.id) || 0;
  const out = await tx(async (c) => {
    const exam = await one('SELECT * FROM exams WHERE id = $1', [examId], c);
    const attempt = await one('SELECT * FROM exam_attempts WHERE exam_id = $1 AND student_id = $2 FOR UPDATE', [examId, req.user.id], c);
    if (!exam || !attempt) return [404, { error: 'No attempt found. Start the exam first.' }];
    if (attempt.status !== 'in_progress') return [409, { error: 'Exam already submitted', score: Number(attempt.score), totalMarks: exam.totalMarks, status: attempt.status }];
    if (Date.now() > new Date(attempt.deadline).getTime() + GRACE_MS) {
      await finalize(attempt, exam, 'auto_submitted', c); // grade what was autosaved before the deadline
      return [403, { error: 'Submission rejected: it arrived after the deadline. Your answers saved before time ran out were auto-submitted.' }];
    }
    // Merge final answers sent with the submit (only valid question ids)
    const ids = new Set(exam.questions.map((x) => String(x.id)));
    const answers = { ...attempt.answers };
    const sent = req.body?.answers && typeof req.body.answers === 'object' && !Array.isArray(req.body.answers) ? req.body.answers : {};
    for (const [k, v] of Object.entries(sent)) if (ids.has(String(k)) && Number.isInteger(Number(v))) answers[k] = Number(v);
    const done = await finalize({ ...attempt, answers }, exam, req.body?.auto ? 'auto_submitted' : 'submitted', c);
    await c.query('UPDATE exam_attempts SET answers = $1 WHERE id = $2', [JSON.stringify(answers), attempt.id]);
    return [200, { score: Number(done.score), totalMarks: exam.totalMarks, status: done.status, message: 'Submitted. Your result will appear once the admin publishes it.' }];
  });
  res.status(out[0]).json(out[1]);
});

exams.get('/notifications', auth, async (req, res) => {
  res.json({ items: await q('SELECT id, kind, message, created_at, is_read FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 30', [req.user.id]) });
});
exams.patch('/notifications/read', auth, async (req, res) => {
  await q('UPDATE notifications SET is_read = TRUE WHERE user_id = $1', [req.user.id]);
  res.json({ ok: true });
});

// ---------------- Admin: exams & date sheet ----------------
const A = [auth, requireRole('admin')];

admin.get('/exams', ...A, async (req, res) => res.json({ items: await examRows() }));

function validate(b) {
  if (!b.courseId || !b.title || !['midterm', 'final'].includes(b.type) || !b.date || !b.startTime || !b.room) return 'Course, title, type, date, start time and room are required';
  if (!(Number(b.durationMinutes) > 0) || !(Number(b.totalMarks) > 0)) return 'Duration and total marks must be positive';
  if (b.questions?.length) {
    if (b.questions.length < 10) return 'An online MCQ exam needs at least 10 questions';
    if (!b.opensAt || !b.closesAt || new Date(b.opensAt) >= new Date(b.closesAt)) return 'Online exam needs an open time before its close time';
    for (const x of b.questions) if (!x.text || !Array.isArray(x.options) || x.options.length < 2 || !(x.correct >= 0 && x.correct < x.options.length)) return 'Every question needs text, at least 2 options and a correct option';
  }
  return null;
}

admin.post('/exams', ...A, async (req, res) => {
  const b = req.body || {};
  const err = validate(b);
  if (err) return res.status(400).json({ error: err });
  const course = await one('SELECT id, semester FROM courses WHERE id = $1', [Number(b.courseId)]);
  if (!course) return res.status(404).json({ error: 'Course not found' });
  const candidate = { id: 0, courseId: course.id, semester: course.semester, title: b.title, date: b.date, startTime: b.startTime, durationMinutes: Number(b.durationMinutes), room: b.room };
  const clashes = await findClashes(candidate, (await examRows()).filter((e) => e.room !== 'Online' || b.room !== 'Online'));
  if (clashes.length) return res.status(409).json({ error: `Clash detected: ${clashes[0].message}`, clashes });
  const questions = (b.questions || []).map((x, i) => ({ id: i + 1, text: x.text, options: x.options, correct: Number(x.correct), marks: Number(x.marks) || 1 }));
  const totalMarks = questions.length ? questions.reduce((s, x) => s + x.marks, 0) : Number(b.totalMarks);
  const e = await one(`INSERT INTO exams (course_id, title, type, date, start_time, duration_minutes, room, total_marks, questions, opens_at, closes_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, [course.id, b.title, b.type, b.date, b.startTime, Number(b.durationMinutes), b.room, totalMarks,
    JSON.stringify(questions), b.opensAt || null, b.closesAt || null]);
  res.status(201).json({ id: e.id, message: 'Exam created' });
});

// Edit an entry. If the date sheet is already published, the entry is marked Revised and affected students are notified.
admin.patch('/exams/:id', ...A, async (req, res) => {
  const id = Number(req.params.id) || 0;
  const all = await examRows();
  const cur = all.find((e) => e.id === id);
  if (!cur) return res.status(404).json({ error: 'Exam not found' });
  const next = { ...cur, ...Object.fromEntries(['date', 'startTime', 'durationMinutes', 'room'].filter((k) => req.body?.[k] != null).map((k) => [k, req.body[k]])) };
  next.durationMinutes = Number(next.durationMinutes);
  const clashes = await findClashes(next, all);
  if (clashes.length) return res.status(409).json({ error: `Clash detected: ${clashes[0].message}`, clashes });
  const revised = cur.isDateSheetPublished;
  await q('UPDATE exams SET date = $1, start_time = $2, duration_minutes = $3, room = $4, revised = revised OR $5 WHERE id = $6',
    [next.date, next.startTime, next.durationMinutes, next.room, revised, id]);
  if (revised) {
    const affected = await q(`SELECT student_id FROM registrations WHERE course_id = $1 AND status = 'registered'`, [cur.courseId]);
    for (const s of affected) await notify(s.studentId, `Date sheet revised: ${cur.title} is now on ${next.date} at ${next.startTime} in ${next.room}.`, 'datesheet');
  }
  res.json({ ok: true, revised, notified: revised });
});

// Publish the date sheet: clash check runs over every entry first
admin.patch('/datesheet/publish', ...A, async (req, res) => {
  const all = (await examRows()).filter((e) => e.room !== 'Online');
  const clashes = [];
  for (const e of all) {
    for (const c of await findClashes(e, all)) if (e.id < c.examId) clashes.push({ ...c, examId: e.id, exam: e.title, withId: c.examId });
  }
  if (clashes.length) return res.status(409).json({ error: `Cannot publish: ${clashes.length} clash(es) found. Fix them first.`, clashes });
  await q('UPDATE exams SET is_date_sheet_published = TRUE');
  const students = await q(`SELECT DISTINCT student_id FROM registrations WHERE status = 'registered'`);
  for (const s of students) await notify(s.studentId, 'Your personalised date sheet has been published.', 'datesheet');
  res.json({ ok: true, message: 'Date sheet published' });
});

module.exports = { exams, admin, findClashes };
