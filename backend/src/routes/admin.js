const admin = require('express').Router(); // /api/admin
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { q, one, tx } = require('../db');
const { auth, requireRole, pager, toCsv, sign } = require('../middleware');
const { verifyLedger, broadcastSeats, challanCode, ledger } = require('../services');
const { clearCourseCache } = require('./registrations');

admin.use(auth, requireRole('admin'));

admin.get('/stats', async (req, res) => {
  const s = await one(`SELECT
      (SELECT COUNT(*)::int FROM users WHERE role = 'student' AND roll_number NOT LIKE 'LOAD-%') AS total_students,
      (SELECT COUNT(*)::int FROM challans c JOIN users u ON u.id = c.student_id WHERE c.status = 'paid' AND u.roll_number NOT LIKE 'LOAD-%') AS challans_paid,
      (SELECT COUNT(*)::int FROM challans c JOIN users u ON u.id = c.student_id WHERE c.status = 'generated' AND u.roll_number NOT LIKE 'LOAD-%') AS challans_unpaid,
      (SELECT COUNT(*)::int FROM challans WHERE status = 'rejected') AS challans_rejected,
      (SELECT COUNT(*)::int FROM registrations r JOIN users u ON u.id = r.student_id WHERE r.created_at >= date_trunc('day', now()) AND r.status <> 'dropped' AND u.roll_number NOT LIKE 'LOAD-%') AS registrations_today,
      (SELECT COUNT(*)::int FROM registrations WHERE status = 'waitlisted') AS waitlisted`);
  const nearlyFullCourses = await q(`SELECT id, code, title, total_seats, enrolled_count, (total_seats - enrolled_count) AS remaining_seats FROM courses
    WHERE offered AND total_seats > 0 AND (enrolled_count >= total_seats * 0.8 OR (enrolled_count > 0 AND total_seats - enrolled_count <= 2)) AND code NOT LIKE 'RACE-%' ORDER BY (total_seats - enrolled_count), code LIMIT 8`);
  const window = await windowView();
  res.json({ ...s, nearlyFullCourses, window });
});

// ---- Courses ----
admin.get('/courses', async (req, res) => {
  const { page, limit, offset } = pager(req.query);
  // Offered-this-term courses only (dataset catalog-only history courses are hidden; ?all=1 shows them)
  const args = []; let w = req.query.all ? '' : 'WHERE offered';
  if (req.query.search) { args.push(`%${req.query.search}%`); w += (w ? ' AND' : 'WHERE') + ' (code ILIKE $1 OR title ILIKE $1)'; }
  const total = (await one(`SELECT COUNT(*)::int n FROM courses ${w}`, args)).n;
  const items = await q(`SELECT id, code, title, credit_hours, semester, department, total_seats, enrolled_count,
      (SELECT COUNT(*)::int FROM registrations r WHERE r.course_id = courses.id AND r.status = 'waitlisted') AS waitlist_count
    FROM courses ${w} ORDER BY semester DESC, code LIMIT ${limit} OFFSET ${offset}`, args);
  res.json({ items, total, page, limit });
});

const courseErr = (b, partial) => {
  if (!partial && (!b.code || !b.title)) return 'Code and title are required';
  if (b.creditHours != null && !(Number(b.creditHours) >= 1 && Number(b.creditHours) <= 6)) return 'Credit hours must be 1–6';
  if (b.totalSeats != null && !(Number(b.totalSeats) >= 1)) return 'Seats must be at least 1';
  if (b.semester != null && !(Number(b.semester) >= 1 && Number(b.semester) <= 8)) return 'Semester must be 1–8';
  return null;
};

admin.post('/courses', async (req, res) => {
  const b = req.body || {};
  const err = courseErr(b);
  if (err) return res.status(400).json({ error: err });
  try {
    const c = await one(`INSERT INTO courses (code, title, credit_hours, semester, department, total_seats) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [String(b.code).trim().toUpperCase(), b.title.trim(), Number(b.creditHours) || 3, Number(b.semester) || 5, b.department || 'CS', Number(b.totalSeats) || 30]);
    clearCourseCache();
    res.status(201).json(c);
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'A course with this code already exists' });
    throw e;
  }
});

admin.patch('/courses/:id', async (req, res) => {
  const b = req.body || {};
  const err = courseErr(b, true);
  if (err) return res.status(400).json({ error: err });
  const cur = await one('SELECT * FROM courses WHERE id = $1', [Number(req.params.id) || 0]);
  if (!cur) return res.status(404).json({ error: 'Course not found' });
  const seats = b.totalSeats != null ? Number(b.totalSeats) : cur.totalSeats;
  if (seats < cur.enrolledCount) return res.status(400).json({ error: `Cannot reduce seats below the ${cur.enrolledCount} students already registered` });
  const c = await one(`UPDATE courses SET title = $1, credit_hours = $2, semester = $3, total_seats = $4 WHERE id = $5 RETURNING *`,
    [b.title ?? cur.title, Number(b.creditHours ?? cur.creditHours), Number(b.semester ?? cur.semester), seats, cur.id]);
  clearCourseCache();
  broadcastSeats(cur.id);
  res.json(c);
});

// ---- Registration window ----
// One registration window per semester (dataset). ?semester= / body.semester picks it; default = first semester.
// Response = the selected window + `all` (every semester's status) so the UI can switch between them.
const windowView = async (semester) => {
  const all = await q('SELECT * FROM registration_windows WHERE semester <> 9 ORDER BY semester');
  const now = Date.now();
  const withOpen = all.map((w) => ({ ...w, openNow: w.isOpen && now >= new Date(w.startTime) && now <= new Date(w.endTime) }));
  const sel = withOpen.find((w) => w.semester === Number(semester)) || withOpen[0];
  return sel ? { ...sel, all: withOpen } : null;
};
admin.get('/window', async (req, res) => res.json(await windowView(req.query.semester)));
admin.patch('/window', async (req, res) => {
  const b = req.body || {};
  const cur = await windowView(b.semester);
  if (!cur) return res.status(404).json({ error: 'No registration window configured' });
  let start = b.startTime || cur.startTime;
  let end = b.endTime || cur.endTime;
  // Opening a window whose dates already passed: extend it so "Open" really lets students register
  if (b.isOpen === true && !b.endTime && new Date(end) < new Date()) { end = new Date(Date.now() + 7 * 86400000).toISOString(); }
  if (b.isOpen === true && !b.startTime && new Date(start) > new Date()) { start = new Date().toISOString(); }
  if (new Date(end) <= new Date(start)) return res.status(400).json({ error: 'Closing time must be after opening time' });
  await q(`UPDATE registration_windows SET is_open = $1, start_time = $2, end_time = $3 WHERE id = $4`, [b.isOpen ?? cur.isOpen, start, end, cur.id]);
  const w = await windowView(cur.semester);
  ledger('window.update', { semester: w.semester, isOpen: w.isOpen }, req.user.id);
  res.json({ ...w, message: `Semester ${w.semester} registration is ${w.openNow ? 'OPEN' : 'CLOSED'}` });
});

// ---- Registrations per course (JSON or CSV) ----
admin.get('/registrations', async (req, res) => {
  const courseId = Number(req.query.courseId) || null;
  const rows = await q(`SELECT r.id, u.roll_number, u.name, c.code, c.title, r.status, r.created_at FROM registrations r
    JOIN users u ON u.id = r.student_id JOIN courses c ON c.id = r.course_id
    WHERE r.status <> 'dropped' AND ($1::int IS NULL OR r.course_id = $1) AND u.roll_number NOT LIKE 'LOAD-%' ORDER BY c.code, r.status, r.id`, [courseId]);
  if (req.query.format === 'csv') {
    res.set({ 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="registrations${courseId ? `-${rows[0]?.code || courseId}` : ''}.csv"` });
    return res.send(toCsv(rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt).toISOString() }))));
  }
  res.json({ items: rows, total: rows.length });
});

// ---- Students search ----
admin.get('/students', async (req, res) => {
  const { page, limit, offset } = pager(req.query);
  const s = `%${req.query.search || ''}%`;
  const w = `WHERE u.role = 'student' AND u.roll_number NOT LIKE 'LOAD-%' AND (u.name ILIKE $1 OR u.roll_number ILIKE $1)`;
  const total = (await one(`SELECT COUNT(*)::int n FROM users u ${w}`, [s])).n;
  const items = await q(`SELECT u.id, u.name, u.roll_number, u.email, u.semester, u.is_defaulter, u.slot_start,
      (SELECT status FROM challans WHERE student_id = u.id ORDER BY id DESC LIMIT 1) AS fee_status,
      (SELECT COALESCE(SUM(c.credit_hours),0)::int FROM registrations r JOIN courses c ON c.id = r.course_id WHERE r.student_id = u.id AND r.status = 'registered') AS credits
    FROM users u ${w} ORDER BY u.roll_number LIMIT ${limit} OFFSET ${offset}`, [s]);
  res.json({ items, total, page, limit });
});

// ---- Fraud ledger ----
admin.get('/ledger', async (req, res) => {
  const items = await q(`SELECT a.id, a.at, a.action, a.detail, a.hash, a.prev_hash, u.roll_number AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 40`);
  res.json({ items: items.map((i) => ({ ...i, detail: JSON.parse(i.detail) })), integrity: await verifyLedger() });
});

// ---- Registration-day stress test (the visible load demonstration) ----
// Creates 50 synthetic paid students and a fresh 5-seat course, then fires 50 truly simultaneous HTTP
// register requests at this same server and reports how many succeeded. Expected: exactly 5.
async function prepareRace(n = 50, seats = 5) {
  return tx(async (c) => {
    await c.query(`DELETE FROM registrations WHERE course_id IN (SELECT id FROM courses WHERE code = 'RACE-101')`);
    await c.query(`DELETE FROM courses WHERE code = 'RACE-101'`);
    const sem = 9; // isolated 'stress-test' semester so bots never appear in real course lists
    if (!(await c.query('SELECT 1 FROM registration_windows WHERE semester = $1', [sem])).rows.length) {
      await c.query(`INSERT INTO registration_windows (semester, start_time, end_time, is_open) VALUES ($1, now() - interval '1 day', now() + interval '3650 days', TRUE)`, [sem]);
    }
    const course = (await c.query(`INSERT INTO courses (code, title, credit_hours, semester, department, total_seats) VALUES ('RACE-101','Stress Test Elective',1,$1,'CS',$2) RETURNING id`, [sem, seats])).rows[0];
    const hash = bcrypt.hashSync(crypto.randomBytes(8).toString('hex'), 4);
    const tokens = [];
    for (let i = 1; i <= n; i++) {
      const roll = `LOAD-${String(i).padStart(3, '0')}`;
      let u = (await c.query('SELECT id FROM users WHERE roll_number = $1', [roll])).rows[0];
      if (!u) {
        u = (await c.query(`INSERT INTO users (name, roll_number, email, password_hash, role, semester, department, slot_start) VALUES ($1,$2,$3,$4,'student',$5,'CS',now() - interval '1 day') RETURNING id`,
          [`Load Bot ${i}`, roll, `${roll.toLowerCase()}@load.test`, hash, sem])).rows[0];
        const ch = { challanNumber: `CH-LOAD-${i}`, amount: 1, semester: sem, paidAt: new Date() };
        await c.query(`INSERT INTO challans (challan_number, student_id, semester, amount, due_date, status, paid_at, verification_code) VALUES ($1,$2,$3,1,CURRENT_DATE,'paid',$4,$5)`,
          [ch.challanNumber, u.id, sem, ch.paidAt, challanCode(ch, roll)]);
      }
      tokens.push(sign({ id: u.id, role: 'student', semester: sem, rollNumber: roll }));
    }
    return { courseId: course.id, tokens };
  });
}
admin.post('/loadtest/prepare', async (req, res) => {
  const { courseId, tokens } = await prepareRace(Math.min(200, Number(req.body?.requests) || 50), Math.min(50, Number(req.body?.seats) || 5));
  clearCourseCache();
  res.json({ courseId, tokens });
});
admin.post('/loadtest/run', async (req, res) => {
  const n = Math.min(200, Number(req.body?.requests) || 50);
  const seats = Math.min(50, Number(req.body?.seats) || 5);
  const { courseId, tokens } = await prepareRace(n, seats);
  clearCourseCache();
  const base = `http://127.0.0.1:${req.socket.localPort}/api`;
  const t0 = Date.now();
  const outcomes = await Promise.all(tokens.map(async (t, i) => {
    const s = Date.now();
    try {
      const r = await fetch(`${base}/registrations`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify({ courseId }) });
      const body = await r.json();
      return { bot: i + 1, status: r.status, ok: r.status === 201 && body.status === 'registered', message: body.message || body.error, ms: Date.now() - s };
    } catch (e) { return { bot: i + 1, status: 0, ok: false, message: e.message, ms: Date.now() - s }; }
  }));
  const after = await one('SELECT total_seats, enrolled_count FROM courses WHERE id = $1', [courseId]);
  const succeeded = outcomes.filter((o) => o.ok).length;
  res.json({ requests: n, seats, succeeded, rejected: n - succeeded, enrolledCount: after.enrolledCount, correct: succeeded === seats && after.enrolledCount === seats, totalMs: Date.now() - t0, outcomes });
});

module.exports = admin;
