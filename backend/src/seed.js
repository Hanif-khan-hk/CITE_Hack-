// Seeds the database from the official dataset in backend/data (UniversityChaos_Dataset).
// Recreates the schema each run. References (rollNumber, course code) are resolved to ids in SQL.
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { q, tx, exec, end } = require('./db');

const load = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', `${f}.json`), 'utf8'));

// The dataset's registration timeline is set in January 2027. To make the demo work "today", all registration
// timestamps are shifted by one offset so that semester 6/8 slots are open and semester 2/4 slots are still ahead
// (staggered-slot demo). Set SEED_KEEP_DATES=1 to keep the original dates.
const ANCHOR = Date.parse('2027-01-06T10:00:00+05:00');
const SHIFT = process.env.SEED_KEEP_DATES === '1' ? 0 : Date.now() - ANCHOR;
const shift = (iso) => (iso ? new Date(Date.parse(iso) + SHIFT).toISOString() : null);
const shiftDate = (d) => shift(`${d}T12:00:00+05:00`).slice(0, 10);

// Bulk insert: INSERT ... SELECT ... FROM json_to_recordset($1) — one round trip per table.
const bulk = (c, sql, rows) => c.query(sql, [JSON.stringify(rows)]);

async function seed() {
  await exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

  const users = load('users');
  const hashes = {};
  for (const u of users) hashes[u.password] ??= bcrypt.hashSync(u.password, 8);
  const slots = Object.fromEntries(load('registration_slots').map((s) => [s.rollNumber, s]));

  await tx(async (c) => {
    await bulk(c, `INSERT INTO users (name, roll_number, email, password_hash, role, semester, department, program, is_defaulter, slot_start, slot_end)
      SELECT name, "rollNumber", lower(email), "passwordHash", role, semester, department, program, "feeDefaulter", "slotStart", "slotEnd"
      FROM json_to_recordset($1) AS x(name text, "rollNumber" text, email text, "passwordHash" text, role text, semester int, department text,
        program text, "feeDefaulter" boolean, "slotStart" timestamptz, "slotEnd" timestamptz)`,
    users.map((u) => ({ ...u, semester: u.semester || null, program: u.program || null, passwordHash: hashes[u.password],
      slotStart: shift(slots[u.rollNumber]?.slotStart), slotEnd: shift(slots[u.rollNumber]?.slotEnd) })));

    // All catalog courses (needed for result history); the 24 offered this term get seats from courses.json
    const offered = Object.fromEntries(load('courses').map((x) => [x.code, x]));
    await bulk(c, `INSERT INTO courses (code, title, credit_hours, semester, department, total_seats, enrolled_count, offered, teacher_id)
      SELECT code, title, "creditHours", semester, department, "totalSeats", "enrolledCount", offered, (SELECT id FROM users WHERE role = 'teacher' LIMIT 1)
      FROM json_to_recordset($1) AS x(code text, title text, "creditHours" int, semester int, department text, "totalSeats" int, "enrolledCount" int, offered boolean)`,
    load('course_catalog').map((k) => {
      const o = offered[k.courseCode];
      return { code: k.courseCode, title: k.title, creditHours: k.creditHours, semester: k.semester, department: o?.department || 'Computing',
        totalSeats: o?.totalSeats || 0, enrolledCount: o?.enrolledCount || 0, offered: !!o };
    }));

    await bulk(c, `INSERT INTO registrations (student_id, course_id, status, created_at)
      SELECT u.id, k.id, x.status, x."createdAt" FROM json_to_recordset($1) AS x("rollNumber" text, "courseCode" text, status text, "createdAt" timestamptz)
      JOIN users u ON u.roll_number = x."rollNumber" JOIN courses k ON k.code = x."courseCode"`,
    // Pre-demo registrations are dated the day before, so "registrations today" on the admin dashboard starts at 0
    load('registrations').map((r) => ({ ...r, createdAt: new Date(Date.parse(shift(r.createdAt)) - 86400000).toISOString() })));
    // Keep enrolled_count consistent with actual registered rows
    await c.query(`UPDATE courses k SET enrolled_count = (SELECT COUNT(*) FROM registrations r WHERE r.course_id = k.id AND r.status = 'registered')`);

    await bulk(c, `INSERT INTO challans (challan_number, student_id, semester, term, amount, due_date, status, paid_at, verification_code)
      SELECT x."challanNumber", u.id, u.semester, x.term, x.amount, x."dueDate", x.status, x."paidAt", NULLIF(x."verificationCode", '')
      FROM json_to_recordset($1) AS x("challanNumber" text, "rollNumber" text, term text, amount int, "dueDate" date, status text, "paidAt" timestamptz, "verificationCode" text)
      JOIN users u ON u.roll_number = x."rollNumber"`,
    load('challans').map((ch) => ({ ...ch, dueDate: shiftDate(ch.dueDate), paidAt: shift(ch.paidAt || null) })));

    await bulk(c, `INSERT INTO registration_windows (semester, start_time, end_time, is_open)
      SELECT semester, "opensAt", "closesAt", "isOpen" FROM json_to_recordset($1) AS x(semester int, "opensAt" timestamptz, "closesAt" timestamptz, "isOpen" boolean)`,
    load('registration_windows').map((w) => ({ ...w, opensAt: shift(w.opensAt), closesAt: shift(w.closesAt) })));

    // Date sheet (finals, May 2027 — not shifted) + online MCQ quizzes (window relative to seed time)
    const now = Date.now();
    const quizzes = load('online_exams').map((e) => {
      const opens = new Date(now + e.opensInMinutes * 60000);
      return { courseCode: e.courseCode, title: e.title, type: e.type, date: opens.toISOString().slice(0, 10), startTime: opens.toISOString().slice(11, 16),
        durationMinutes: e.durationMinutes, room: 'Online', totalMarks: e.totalMarks, opensAt: opens.toISOString(),
        closesAt: new Date(now + e.closesInMinutes * 60000).toISOString(), isDateSheetPublished: false, isResultPublished: false,
        questions: e.questions.map((q, i) => ({ id: i + 1, text: q.text, options: q.options, correct: q.correctIndex, marks: q.marks })) };
    });
    await bulk(c, `INSERT INTO exams (course_id, title, type, date, start_time, duration_minutes, room, total_marks, questions, opens_at, closes_at, is_date_sheet_published, is_result_published)
      SELECT k.id, x.title, x.type, x.date, x."startTime", x."durationMinutes", x.room, x."totalMarks", COALESCE(x.questions, '[]'), x."opensAt", x."closesAt", x."isDateSheetPublished", x."isResultPublished"
      FROM json_to_recordset($1) AS x("courseCode" text, title text, type text, date date, "startTime" time, "durationMinutes" int, room text, "totalMarks" int,
        questions jsonb, "opensAt" timestamptz, "closesAt" timestamptz, "isDateSheetPublished" boolean, "isResultPublished" boolean)
      JOIN courses k ON k.code = x."courseCode"`,
    [...load('date_sheet_exams'), ...quizzes]);

    // Past-semester results (already published) — used for GPA/CGPA
    await bulk(c, `INSERT INTO results (student_id, course_id, marks, total_marks, grade, grade_points, semester, is_published, published_at)
      SELECT u.id, k.id, x.marks, x."totalMarks", x.grade, x."gradePoints", x.semester, x."isPublished", now() - interval '60 days'
      FROM json_to_recordset($1) AS x("rollNumber" text, "courseCode" text, marks numeric, "totalMarks" numeric, grade text, "gradePoints" numeric, semester int, "isPublished" boolean)
      JOIN users u ON u.roll_number = x."rollNumber" JOIN courses k ON k.code = x."courseCode"`,
    load('results_history'));
  });

  const counts = await q(`SELECT (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM courses WHERE offered) offered_courses,
    (SELECT COUNT(*) FROM registrations) registrations, (SELECT COUNT(*) FROM challans) challans, (SELECT COUNT(*) FROM exams) exams, (SELECT COUNT(*) FROM results) results`);
  return counts[0];
}

module.exports = { seed };

if (require.main === module) {
  seed().then((counts) => {
    console.log('Seed complete:', counts);
    console.log('Logins (roll number or email): ADMIN-001 / Admin@123, TCH-001 / Teacher@123, students e.g. FA24-BCS-001 / Student@123 — see backend/data/README.md');
    return end();
  }).catch((e) => { console.error('Seed failed:', e.message); process.exit(1); });
}
