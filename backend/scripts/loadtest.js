// Registration-day load test: fires N simultaneous POST /registrations at one course from N different eligible
// students and prints how many succeeded. Exactly the free seats must succeed — never more.
//
//   npm run loadtest                         -> CSC366 (5 seats), frees the course first so the answer is exactly 5
//   npm run loadtest -- --course CSC485 --keep   -> another course, keep existing registrations
//   API_URL=https://<backend>.vercel.app/api npm run loadtest   -> against the deployed backend
require('dotenv').config({ quiet: true });
const { pool, q, one } = require('../src/db');

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : def; };
const API = process.env.API_URL || `http://localhost:${process.env.PORT || 5000}/api`;
const CODE = arg('course', 'CSC366');
const N = Number(arg('n', 50));
const KEEP = process.argv.includes('--keep');
const PASSWORD = 'Student@123';

async function main() {
  const course = await one('SELECT * FROM courses WHERE code = $1', [CODE]);
  if (!course) throw new Error(`Course ${CODE} not found`);

  if (!KEEP) {
    // Fresh run: free every seat of the target course so the expected answer equals total_seats
    await q(`UPDATE registrations SET status = 'dropped' WHERE course_id = $1 AND status <> 'dropped'`, [course.id]);
    await q('UPDATE courses SET enrolled_count = 0 WHERE id = $1', [course.id]);
  }
  const before = await one('SELECT total_seats, enrolled_count FROM courses WHERE id = $1', [course.id]);
  const free = before.totalSeats - before.enrolledCount;

  // Students who pass every other rule (paid, open window + slot, credit room), so only seat limits decide
  const students = await q(`SELECT u.roll_number FROM users u
    JOIN registration_windows w ON w.semester = u.semester AND w.is_open AND now() BETWEEN w.opens_at AND w.closes_at
    WHERE u.role = 'student' AND u.semester = $1 AND NOT u.is_defaulter AND (u.slot_start IS NULL OR u.slot_start <= now())
      AND (SELECT status FROM challans c WHERE c.student_id = u.id ORDER BY id DESC LIMIT 1) = 'paid'
      AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.student_id = u.id AND r.course_id = $2 AND r.status <> 'dropped')
      AND (SELECT COALESCE(SUM(k.credit_hours), 0) FROM registrations r JOIN courses k ON k.id = r.course_id
           WHERE r.student_id = u.id AND r.status IN ('registered','waitlisted')) + $3 <= 18
    ORDER BY u.roll_number LIMIT $4`, [course.semester, course.id, course.creditHours, N]);
  await pool.end();
  if (!students.length) throw new Error('No eligible students found — run `npm run seed` first');

  console.log(`Target ${CODE}: ${before.totalSeats} seats, ${before.enrolledCount} taken, ${free} free`);
  console.log(`Logging in ${students.length} different students against ${API} ...`);
  const tokens = await Promise.all(students.map(async (s) => {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: s.rollNumber, password: PASSWORD }) });
    if (!r.ok) throw new Error(`Login failed for ${s.rollNumber}: ${r.status}`);
    return (await r.json()).token;
  }));

  console.log(`Firing ${tokens.length} simultaneous registration requests...`);
  const t0 = Date.now();
  const results = await Promise.all(tokens.map((t) => fetch(`${API}/registrations`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify({ courseId: course.id }),
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))));
  const ms = Date.now() - t0;

  const ok = results.filter((r) => r.status === 201 && r.body.status === 'registered').length;
  const byError = {};
  results.filter((r) => r.status !== 201).forEach((r) => { const k = `${r.status} ${r.body.code || r.body.error}`; byError[k] = (byError[k] || 0) + 1; });
  console.log(`Done in ${ms} ms`);
  console.log('Rejected:', byError);
  console.log(`Succeeded: ${ok} (expected ${free})  ->  ${ok === free ? 'PASS: no overbooking' : 'FAIL'}`);
  process.exit(ok === free ? 0 : 1);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
