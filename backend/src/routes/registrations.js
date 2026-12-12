// M3: Course registration with fair seat handling.
// Seats are taken with ONE atomic statement: UPDATE ... SET enrolled_count = enrolled_count + 1 WHERE enrolled_count < total_seats.
// Postgres row locks make concurrent requests queue on that row and re-check the condition, so a course can never be overbooked.
const courses = require('express').Router();
const registrations = require('express').Router();
const { q, one, tx } = require('../db');
const { auth, requireRole, limiter, pager } = require('../middleware');

const MAX_CREDITS = 18;
const fail = (status, error, extra = {}) => Object.assign(new Error(error), { status, extra });

// ---- Course list (cached 5s per query: registration-day load handling) ----
const cache = new Map();
const CACHE_MS = 5000;

courses.get('/', auth, async (req, res) => {
  const semester = req.user.role === 'student' ? req.user.semester : Number(req.query.semester) || null;
  const { page, limit, offset } = pager(req.query);
  const search = String(req.query.search || '').trim();
  const key = `${semester}|${page}|${limit}|${search}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return res.json({ ...hit.data, cached: true });

  const args = [semester, search ? `%${search}%` : null];
  const where = `offered AND ($1::int IS NULL OR semester = $1) AND ($2::text IS NULL OR code ILIKE $2 OR title ILIKE $2)`;
  const total = (await one(`SELECT COUNT(*)::int n FROM courses WHERE ${where}`, args)).n;
  const items = await q(`SELECT id, code, title, credit_hours, semester, total_seats, enrolled_count, total_seats - enrolled_count AS remaining_seats
    FROM courses WHERE ${where} ORDER BY code LIMIT ${limit} OFFSET ${offset}`, args);
  const data = { items, total, page };
  cache.set(key, { at: Date.now(), data });
  res.json(data);
});

// ---- Shared eligibility checks ----
async function windowFor(semester, c) {
  return one('SELECT semester, is_open, opens_at, closes_at FROM registration_windows WHERE semester = $1', [semester], c);
}
const windowIsOpen = (w) => !!w && w.isOpen && Date.now() >= new Date(w.opensAt) && Date.now() <= new Date(w.closesAt);

async function assertCanChange(student, c) {
  const w = await windowFor(student.semester, c);
  if (!windowIsOpen(w)) throw fail(403, `Registration window is closed for semester ${student.semester}`, { code: 'WINDOW_CLOSED' });
  if (student.slotStart && Date.now() < new Date(student.slotStart)) {
    throw fail(403, `Your registration slot starts at ${new Date(student.slotStart).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`, { code: 'SLOT_NOT_STARTED', slotStart: student.slotStart });
  }
}

// ---- Register ----
registrations.post('/', auth, requireRole('student'), limiter(15, 10000, 'user'), async (req, res) => {
  const courseId = Number(req.body?.courseId);
  const joinWaitlist = !!req.body?.joinWaitlist;
  if (!courseId) return res.status(400).json({ error: 'courseId is required' });

  const result = await tx(async (c) => {
    // Lock the student's row: serialises this student's own requests (double click, two tabs) so the duplicate
    // and credit-limit checks below cannot both pass at the same time.
    const student = await one('SELECT * FROM users WHERE id = $1 FOR UPDATE', [req.user.id], c);
    const course = await one('SELECT * FROM courses WHERE id = $1', [courseId], c);
    if (!course || !course.offered) throw fail(404, 'Course not found');
    if (course.semester !== student.semester) throw fail(400, `${course.code} is not offered for your semester`);

    await assertCanChange(student, c);

    const challan = await one('SELECT status FROM challans WHERE student_id = $1 ORDER BY id DESC LIMIT 1', [student.id], c);
    if (!challan || challan.status !== 'paid') throw fail(403, 'Fee unpaid: pay your challan before registering', { code: 'FEE_UNPAID' });
    if (student.isDefaulter) throw fail(403, 'You are marked as a fee defaulter. Contact the accounts office.', { code: 'DEFAULTER' });

    const existing = await one(`SELECT status FROM registrations WHERE student_id = $1 AND course_id = $2 AND status <> 'dropped'`, [student.id, courseId], c);
    if (existing) throw fail(409, existing.status === 'registered' ? `Already registered in ${course.code}` : `Already on the waitlist for ${course.code}`, { code: 'DUPLICATE' });

    const { credits } = await one(`SELECT COALESCE(SUM(k.credit_hours), 0)::int credits FROM registrations r JOIN courses k ON k.id = r.course_id
      WHERE r.student_id = $1 AND r.status IN ('registered','waitlisted')`, [student.id], c);
    if (credits + course.creditHours > MAX_CREDITS) {
      throw fail(400, `Credit limit exceeded: you have ${credits} credit hours, ${course.code} adds ${course.creditHours} (max ${MAX_CREDITS})`, { code: 'CREDIT_LIMIT' });
    }

    // Atomic seat grab — no read-then-write
    const seat = await one(`UPDATE courses SET enrolled_count = enrolled_count + 1
      WHERE id = $1 AND enrolled_count < total_seats RETURNING total_seats - enrolled_count AS remaining`, [courseId], c);
    if (!seat && !joinWaitlist) throw fail(409, `Course full: ${course.code} has no free seats. You can join the waitlist.`, { code: 'COURSE_FULL', canWaitlist: true });

    const status = seat ? 'registered' : 'waitlisted';
    const reg = await one(`INSERT INTO registrations (student_id, course_id, status) VALUES ($1, $2, $3) RETURNING *`, [student.id, courseId, status], c);
    const position = seat ? null : (await one(`SELECT COUNT(*)::int n FROM registrations WHERE course_id = $1 AND status = 'waitlisted' AND id <= $2`, [courseId, reg.id], c)).n;
    return { status, registration: reg, course: { code: course.code, title: course.title }, remainingSeats: seat?.remaining ?? 0, waitlistPosition: position,
      message: seat ? `Registered in ${course.code}` : `${course.code} is full. You are #${position} on the waitlist.` };
  });
  res.status(201).json(result);
});

// ---- Drop (auto-promotes the first waitlisted student) ----
registrations.delete('/:id', auth, requireRole('student'), async (req, res) => {
  const result = await tx(async (c) => {
    const reg = await one(`SELECT * FROM registrations WHERE id = $1 AND student_id = $2`, [Number(req.params.id) || 0, req.user.id], c);
    if (!reg || reg.status === 'dropped') throw fail(404, 'Registration not found');
    const student = await one('SELECT * FROM users WHERE id = $1', [req.user.id], c);
    await assertCanChange(student, c);

    // Lock the course row so drop/promotion and new registrations on this course happen one at a time
    const course = await one('SELECT * FROM courses WHERE id = $1 FOR UPDATE', [reg.courseId], c);
    await q(`UPDATE registrations SET status = 'dropped' WHERE id = $1`, [reg.id], c);
    if (reg.status === 'waitlisted') return { ok: true, promoted: null, message: `Left the waitlist for ${course.code}` };

    const next = await one(`SELECT r.id, r.student_id FROM registrations r WHERE r.course_id = $1 AND r.status = 'waitlisted'
      ORDER BY r.id LIMIT 1 FOR UPDATE`, [course.id], c);
    if (next) {
      // Seat passes directly to the first waitlisted student; enrolled_count stays the same
      await q(`UPDATE registrations SET status = 'registered' WHERE id = $1`, [next.id], c);
      await q(`INSERT INTO notifications (user_id, message) VALUES ($1, $2)`,
        [next.studentId, `Good news: a seat opened in ${course.code} ${course.title} and you have been registered from the waitlist.`], c);
    } else {
      await q(`UPDATE courses SET enrolled_count = enrolled_count - 1 WHERE id = $1`, [course.id], c);
    }
    return { ok: true, promoted: next?.studentId ?? null, message: `Dropped ${course.code}` + (next ? ' (seat given to the first waitlisted student)' : '') };
  });
  res.json(result);
});

// ---- My registrations ----
registrations.get('/my', auth, requireRole('student'), async (req, res) => {
  const student = await one('SELECT semester, slot_start, slot_end FROM users WHERE id = $1', [req.user.id]);
  const items = await q(`SELECT r.id, r.status, r.created_at, k.id AS course_id, k.code, k.title, k.credit_hours,
      CASE WHEN r.status = 'waitlisted' THEN (SELECT COUNT(*)::int FROM registrations w WHERE w.course_id = r.course_id AND w.status = 'waitlisted' AND w.id <= r.id) END AS waitlist_position
    FROM registrations r JOIN courses k ON k.id = r.course_id
    WHERE r.student_id = $1 AND r.status <> 'dropped' ORDER BY r.status, k.code`, [req.user.id]);
  const totalCredits = items.filter((i) => i.status === 'registered').reduce((s, i) => s + i.creditHours, 0);
  const w = await windowFor(student.semester);
  res.json({ items, totalCredits, maxCredits: MAX_CREDITS, slot: { start: student.slotStart, end: student.slotEnd, open: !student.slotStart || Date.now() >= new Date(student.slotStart) },
    window: w && { ...w, open: windowIsOpen(w) } });
});

module.exports = { courses, registrations, windowFor, windowIsOpen };
