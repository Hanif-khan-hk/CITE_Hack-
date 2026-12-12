const courses = require('express').Router(); // /api/courses
const regs = require('express').Router(); // /api/registrations
const { q, one, tx } = require('../db');
const { auth, requireRole, pager, limiter } = require('../middleware');
const { ledger, notify, subscribeSeats, broadcastSeats, currentChallan } = require('../services');

const MAX_CREDITS = Number(process.env.MAX_CREDITS || 18);

// ---- Course list cache: 5 seconds per (semester, page, search). Registration-day traffic is mostly
// students refreshing this list, so 1000 refreshes in 5s become 1 DB query. Seat changes clear it.
const cache = new Map();
const CACHE_MS = 5000;
const clearCourseCache = () => cache.clear();

courses.get('/', auth, async (req, res) => {
  const semester = req.user.role === 'student' ? req.user.semester : Number(req.query.semester) || null;
  const { page, limit, offset } = pager(req.query);
  const search = String(req.query.search || '').trim();
  const key = `${semester}|${page}|${limit}|${search}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) { res.set('X-Cache', 'HIT'); return res.json(hit.body); }

  const args = []; const where = ['offered']; // only courses offered this term (catalog-only history courses hidden)
  if (semester) { args.push(semester); where.push(`semester = $${args.length}`); }
  if (search) { args.push(`%${search}%`); where.push(`(code ILIKE $${args.length} OR title ILIKE $${args.length})`); }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (await one(`SELECT COUNT(*)::int n FROM courses ${w}`, args)).n;
  // Lightweight response: only the fields the registration page renders
  const items = await q(`SELECT id, code, title, credit_hours, total_seats, enrolled_count, (total_seats - enrolled_count) AS remaining_seats,
      (SELECT COUNT(*)::int FROM registrations r WHERE r.course_id = courses.id AND r.status = 'waitlisted') AS waitlist_count
    FROM courses ${w} ORDER BY code LIMIT ${limit} OFFSET ${offset}`, args);
  const body = { items, total, page, limit, cachedAt: new Date().toISOString() };
  cache.set(key, { at: Date.now(), body });
  res.set('X-Cache', 'MISS');
  res.json(body);
});

// Live seat counter (Server-Sent Events). Public: seat counts are not sensitive.
courses.get('/live', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  res.write(': connected\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  res.on('close', () => clearInterval(ping));
  subscribeSeats(res);
});

// Polling fallback for hosts that cannot stream (Vercel serverless): one tiny response with every offered
// course's seat count. Shared 2 s cache, so 1,000 students polling = ~1 DB query per 2 s per instance.
let seatsCache = { at: 0, body: null };
courses.get('/seats', async (req, res) => {
  if (!seatsCache.body || Date.now() - seatsCache.at > 2000) {
    const items = await q(`SELECT id, code, total_seats, enrolled_count, total_seats - enrolled_count AS remaining_seats
      FROM courses WHERE offered AND semester <> 9 ORDER BY code`);
    seatsCache = { at: Date.now(), body: { items, at: new Date().toISOString() } };
  }
  res.set('Cache-Control', 'no-store').json(seatsCache.body);
});

class Reject extends Error { constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; } }

async function eligibility(c, student, course) {
  const win = await one('SELECT * FROM registration_windows WHERE semester = $1 ORDER BY id DESC LIMIT 1', [student.semester], c);
  const now = new Date();
  if (!win || !win.isOpen || now < new Date(win.startTime) || now > new Date(win.endTime)) throw new Reject(403, 'Registration window is closed', { code: 'WINDOW_CLOSED' });
  if (student.slotStart && now < new Date(student.slotStart)) {
    throw new Reject(403, `Your registration slot starts at ${new Date(student.slotStart).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`, { code: 'SLOT_NOT_STARTED', slotStart: student.slotStart });
  }
  const ch = await currentChallan(student.id, c);
  if (!ch || ch.status !== 'paid') throw new Reject(402, 'Fee unpaid: pay your semester challan before registering', { code: 'FEE_UNPAID' });
  if (student.isDefaulter) throw new Reject(403, 'Fee defaulter: clear previous dues with the accounts office', { code: 'DEFAULTER' });
  if (!course || !course.offered || course.semester !== student.semester) throw new Reject(404, 'Course is not offered for your semester', { code: 'NOT_OFFERED' });
}

// Register. Seat safety does NOT rely on reading the count first: the conditional UPDATE
//   UPDATE courses SET enrolled_count = enrolled_count + 1 WHERE id = $1 AND enrolled_count < total_seats
// is a single atomic statement, so with 50 simultaneous requests for a 5-seat course exactly 5 rows update.
// A CHECK constraint (enrolled_count <= total_seats) and a partial UNIQUE index (one active row per student+course)
// are the database-level safety nets.
regs.post('/', auth, requireRole('student'), limiter(30, 60000, true), async (req, res) => {
  const courseId = Number(req.body?.courseId) || 0;
  const joinWaitlist = !!req.body?.waitlist;
  try {
    const out = await tx(async (c) => {
      // Lock this student's row: serializes this student's own concurrent clicks (credit-limit safety)
      const student = await one('SELECT * FROM users WHERE id = $1 FOR UPDATE', [req.user.id], c);
      const course = await one('SELECT * FROM courses WHERE id = $1', [courseId], c);
      await eligibility(c, student, course);

      const existing = await one(`SELECT status FROM registrations WHERE student_id = $1 AND course_id = $2 AND status <> 'dropped'`, [student.id, courseId], c);
      if (existing) throw new Reject(409, existing.status === 'registered' ? 'Already registered in this course' : 'You are already on the waitlist for this course', { code: 'DUPLICATE' });

      const { credits } = await one(`SELECT COALESCE(SUM(co.credit_hours),0)::int AS credits FROM registrations r JOIN courses co ON co.id = r.course_id
        WHERE r.student_id = $1 AND r.status = 'registered'`, [student.id], c);
      if (credits + course.creditHours > MAX_CREDITS) {
        throw new Reject(422, `Credit limit exceeded: you have ${credits} credit hours, ${course.code} adds ${course.creditHours} (max ${MAX_CREDITS})`, { code: 'CREDIT_LIMIT' });
      }

      const seat = await one(`UPDATE courses SET enrolled_count = enrolled_count + 1
        WHERE id = $1 AND enrolled_count < total_seats RETURNING enrolled_count, total_seats`, [courseId], c);
      if (seat) {
        const reg = await one(`INSERT INTO registrations (student_id, course_id, status) VALUES ($1,$2,'registered') RETURNING *`, [student.id, courseId], c);
        return { status: 'registered', registration: reg, course, remainingSeats: seat.totalSeats - seat.enrolledCount };
      }
      if (!joinWaitlist) throw new Reject(409, `Course full: all ${course.totalSeats} seats of ${course.code} are taken. You can join the waitlist.`, { code: 'COURSE_FULL', canWaitlist: true });
      const reg = await one(`INSERT INTO registrations (student_id, course_id, status) VALUES ($1,$2,'waitlisted') RETURNING *`, [student.id, courseId], c);
      const { pos } = await one(`SELECT COUNT(*)::int pos FROM registrations WHERE course_id = $1 AND status = 'waitlisted' AND id <= $2`, [courseId, reg.id], c);
      return { status: 'waitlisted', registration: reg, course, waitlistPosition: pos };
    });
    clearCourseCache();
    if (out.status === 'registered') broadcastSeats(courseId);
    ledger(`seat.${out.status}`, { course: out.course.code, student: req.user.rollNumber }, req.user.id);
    res.status(201).json({ status: out.status, registration: out.registration, remainingSeats: out.remainingSeats, waitlistPosition: out.waitlistPosition,
      message: out.status === 'registered' ? `Registered in ${out.course.code}` : `Added to the ${out.course.code} waitlist at position ${out.waitlistPosition}` });
  } catch (e) {
    if (e instanceof Reject) return res.status(e.status).json({ error: e.message, ...e.extra });
    if (e.code === '23505') return res.status(409).json({ error: 'Already registered in this course', code: 'DUPLICATE' }); // unique index caught a race
    throw e;
  }
});

// Drop a course. If a seat frees up, the first eligible waitlisted student is promoted in the same transaction.
regs.delete('/:id', auth, requireRole('student'), async (req, res) => {
  try {
    const out = await tx(async (c) => {
      const reg = await one(`SELECT r.*, co.code, co.semester FROM registrations r JOIN courses co ON co.id = r.course_id WHERE r.id = $1 FOR UPDATE OF r`, [Number(req.params.id) || 0], c);
      if (!reg || reg.studentId !== req.user.id || reg.status === 'dropped') throw new Reject(404, 'Registration not found');
      const win = await one('SELECT * FROM registration_windows WHERE semester = $1 ORDER BY id DESC LIMIT 1', [reg.semester], c);
      const now = new Date();
      if (!win || !win.isOpen || now < new Date(win.startTime) || now > new Date(win.endTime)) throw new Reject(403, 'Registration window is closed: courses can no longer be dropped');
      await c.query(`UPDATE registrations SET status = 'dropped' WHERE id = $1`, [reg.id]);
      if (reg.status !== 'registered') return { reg, promoted: null };

      // Seat freed: hand it to the earliest waitlisted student who still fits the credit limit
      const waiting = await q(`SELECT r.id, r.student_id, u.roll_number FROM registrations r JOIN users u ON u.id = r.student_id
        WHERE r.course_id = $1 AND r.status = 'waitlisted' ORDER BY r.id FOR UPDATE OF r`, [reg.courseId], c);
      const course = await one('SELECT credit_hours FROM courses WHERE id = $1', [reg.courseId], c);
      for (const w of waiting) {
        const { credits } = await one(`SELECT COALESCE(SUM(co.credit_hours),0)::int AS credits FROM registrations r JOIN courses co ON co.id = r.course_id
          WHERE r.student_id = $1 AND r.status = 'registered'`, [w.studentId], c);
        if (credits + course.creditHours > MAX_CREDITS) continue;
        await c.query(`UPDATE registrations SET status = 'registered' WHERE id = $1`, [w.id]);
        await notify(w.studentId, `Good news: a seat opened in ${reg.code} and you were moved from the waitlist to REGISTERED.`, 'seat', c);
        return { reg, promoted: w };
      }
      await c.query('UPDATE courses SET enrolled_count = enrolled_count - 1 WHERE id = $1', [reg.courseId]);
      return { reg, promoted: null };
    });
    clearCourseCache();
    broadcastSeats(out.reg.courseId);
    ledger('seat.dropped', { course: out.reg.code, student: req.user.rollNumber, promoted: out.promoted?.rollNumber || null }, req.user.id);
    if (out.promoted) ledger('seat.promoted', { course: out.reg.code, student: out.promoted.rollNumber }, null);
    res.json({ ok: true, promoted: out.promoted ? out.promoted.studentId : null,
      message: out.promoted ? `Dropped ${out.reg.code}. Your seat went to the next student on the waitlist.` : `Dropped ${out.reg.code}.` });
  } catch (e) {
    if (e instanceof Reject) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

regs.get('/my', auth, requireRole('student'), async (req, res) => {
  const rows = await q(`SELECT r.id, r.status, r.created_at, co.id AS course_id, co.code, co.title, co.credit_hours, co.total_seats, co.enrolled_count,
      CASE WHEN r.status = 'waitlisted' THEN (SELECT COUNT(*)::int FROM registrations w WHERE w.course_id = r.course_id AND w.status = 'waitlisted' AND w.id <= r.id) END AS waitlist_position
    FROM registrations r JOIN courses co ON co.id = r.course_id WHERE r.student_id = $1 AND r.status <> 'dropped' ORDER BY r.status, co.code`, [req.user.id]);
  const items = rows.map((r) => ({ id: r.id, status: r.status, createdAt: r.createdAt, waitlistPosition: r.waitlistPosition,
    course: { id: r.courseId, code: r.code, title: r.title, creditHours: r.creditHours, totalSeats: r.totalSeats, enrolledCount: r.enrolledCount } }));
  const totalCredits = items.filter((i) => i.status === 'registered').reduce((s, i) => s + i.course.creditHours, 0);
  const u = await one('SELECT slot_start, semester FROM users WHERE id = $1', [req.user.id]);
  const win = await one('SELECT * FROM registration_windows WHERE semester = $1 ORDER BY id DESC LIMIT 1', [u.semester]);
  const now = new Date();
  const windowOpen = !!win && win.isOpen && now >= new Date(win.startTime) && now <= new Date(win.endTime);
  res.json({ items, totalCredits, maxCredits: MAX_CREDITS, slot: u.slotStart, window: win ? { isOpen: windowOpen, startTime: win.startTime, endTime: win.endTime } : null });
});

module.exports = { courses, regs, clearCourseCache, MAX_CREDITS };
