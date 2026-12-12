const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { exec, tx, end, driverName } = require('./db');
const { challanCode } = require('./services');

const H = 3600000;
const D = 86400000;
const at = (ms) => new Date(Date.now() + ms);
const day = (n) => at(n * D).toISOString().slice(0, 10);

// Recreates the schema and loads synthetic demo data. Safe to re-run (drops everything first).
async function seed() {
  await exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

  await tx(async (c) => {
    const ins = async (sql, params) => (await c.query(sql, params)).rows[0]?.id;
    const hash = (p) => bcrypt.hashSync(p, 10);
    const studentHash = hash('student123');
    const user = (name, roll, email, pw, role, sem, defaulter, slot) => ins(
      `INSERT INTO users (name, roll_number, email, password_hash, role, semester, department, is_defaulter, slot_start)
       VALUES ($1,$2,$3,$4,$5,$6,'CS',$7,$8) RETURNING id`, [name, roll, email, pw, role, sem, defaulter, slot]);

    await user('Registrar Office', 'ADMIN-01', 'admin@uni.edu', hash('admin123'), 'admin', null, false, null);
    const teacherId = await user('Dr. Sara Malik', 'TCH-01', 'teacher@uni.edu', hash('teacher123'), 'teacher', null, false, null);

    // Staggered slots by roll-number range: 001-004 opened 2h ago, 005-007 opened 1h ago, 008 opens in 2h (blocked demo),
    // 009-010 opened 30 min ago. This spreads the "everyone logs in at 9:00" spike over several waves.
    const slotFor = (i) => (i < 4 ? at(-2 * H) : i < 7 ? at(-H) : i === 7 ? at(2 * H) : at(-H / 2));
    const names = ['Ali Raza', 'Ayesha Khan', 'Bilal Ahmed', 'Fatima Noor', 'Hamza Tariq', 'Zainab Shah', 'Usman Javed', 'Mariam Iqbal', 'Saad Qureshi', 'Hira Abbasi'];
    const students = [];
    for (const [i, name] of names.entries()) {
      const n = String(i + 1).padStart(3, '0');
      students.push({ id: await user(name, `FA23-BCS-${n}`, `bcs${n}@student.uni.edu`, studentHash, 'student', 5, i === 9, slotFor(i)), roll: `FA23-BCS-${n}` });
    }

    const crs = {};
    for (const [code, title, cr, sem, seats] of [
      ['CS-301', 'Software Engineering', 3, 5, 40], ['CS-302', 'Database Systems', 4, 5, 40], ['CS-303', 'Operating Systems', 3, 5, 40],
      ['CS-304', 'Computer Networks', 3, 5, 40], ['CS-305', 'Artificial Intelligence', 3, 5, 40], ['CS-306', 'Web Engineering', 3, 5, 40],
      ['CS-498', 'Cloud Computing', 3, 5, 3], ['CS-499', 'Blockchain Fundamentals', 3, 5, 5],
      ['CS-310', 'Technical Writing', 2, 5, 30], ['CS-201', 'Data Structures', 3, 4, 50], ['CS-202', 'Discrete Mathematics', 3, 4, 50],
    ]) {
      crs[code] = await ins(`INSERT INTO courses (code, title, credit_hours, semester, department, total_seats, teacher_id)
        VALUES ($1,$2,$3,$4,'CS',$5,$6) RETURNING id`, [code, title, cr, sem, seats, teacherId]);
    }

    // Challans: 001-008 paid (HMAC verification code), 009-010 unpaid (010 is also a fee defaulter)
    for (const [i, s] of students.entries()) {
      const paid = i < 8;
      const ch = { challanNumber: `CH-2026-${1001 + i}`, amount: 85000, semester: 5, paidAt: paid ? at(-2 * D) : null };
      await c.query(`INSERT INTO challans (challan_number, student_id, semester, amount, due_date, status, paid_at, verification_code)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [ch.challanNumber, s.id, 5, ch.amount, i === 9 ? day(-5) : day(10), paid ? 'paid' : 'generated',
        ch.paidAt, paid ? challanCode(ch, s.roll) : null]);
    }

    // Paid students 001-008 pre-registered in CS-301/302/303 (10 credit hours)
    for (const code of ['CS-301', 'CS-302', 'CS-303']) {
      for (const s of students.slice(0, 8)) {
        await c.query(`INSERT INTO registrations (student_id, course_id, status, created_at) VALUES ($1,$2,'registered',$3)`, [s.id, crs[code], at(-D)]);
      }
      await c.query('UPDATE courses SET enrolled_count = 8 WHERE id = $1', [crs[code]]);
    }
    // CS-498 (3 seats): 2 taken -> exactly one "last seat" for the race demo
    for (const s of students.slice(4, 6)) {
      await c.query(`INSERT INTO registrations (student_id, course_id, status, created_at) VALUES ($1,$2,'registered',$3)`, [s.id, crs['CS-498'], at(-H)]);
    }
    await c.query('UPDATE courses SET enrolled_count = 2 WHERE id = $1', [crs['CS-498']]);

    await c.query(`INSERT INTO registration_windows (semester, start_time, end_time, is_open) VALUES (5,$1,$2,TRUE)`, [at(-D), at(7 * D)]);

    const exam = (e) => ins(`INSERT INTO exams (course_id, title, type, date, start_time, duration_minutes, room, total_marks, questions, opens_at, closes_at, is_date_sheet_published, is_result_published)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [e.course, e.title, e.type, e.date, e.time, e.dur, e.room, e.total, JSON.stringify(e.questions || []), e.opensAt || null, e.closesAt || null, !!e.pub, !!e.resPub]);

    // Date sheet: 6 midterms, unpublished. Deliberate clash: CS-305 (09:00-11:00) and CS-306 (10:00-12:00) in room A-103 on the same day.
    for (const [code, d, time, room] of [['CS-301', 3, '09:00', 'A-101'], ['CS-302', 4, '09:00', 'A-102'], ['CS-303', 5, '09:00', 'A-101'],
      ['CS-304', 6, '13:00', 'B-201'], ['CS-305', 7, '09:00', 'A-103'], ['CS-306', 7, '10:00', 'A-103']]) {
      await exam({ course: crs[code], title: `${code} Midterm`, type: 'midterm', date: day(d), time, dur: 120, room, total: 50 });
    }

    // Online MCQ exam for CS-301: window open now for 3 hours, 15-minute duration, 10 questions x 1 mark
    const questions = [
      ['HTTP status for "Not Found"?', ['200', '301', '404', '500'], 2], ['SQL keyword to remove duplicates?', ['UNIQUE', 'DISTINCT', 'GROUP', 'ONLY'], 1],
      ['Which is NOT an SDLC model?', ['Waterfall', 'Spiral', 'Agile', 'Bubble'], 3], ['Big-O of binary search?', ['O(n)', 'O(log n)', 'O(1)', 'O(n^2)'], 1],
      ['Git command to upload commits?', ['pull', 'fetch', 'push', 'clone'], 2], ['Which is a NoSQL DB?', ['MySQL', 'MongoDB', 'PostgreSQL', 'SQLite'], 1],
      ['UML diagram for object interactions over time?', ['Class', 'Sequence', 'Use case', 'Deployment'], 1], ['JWT stands for?', ['Java Web Token', 'JSON Web Token', 'JSON Wide Type', 'Joint Web Tool'], 1],
      ['Testing individual functions is called?', ['Unit testing', 'System testing', 'Acceptance testing', 'Load testing'], 0], ['REST verb to partially update?', ['GET', 'POST', 'PATCH', 'TRACE'], 2],
    ].map(([text, options, correct], i) => ({ id: i + 1, text, options, correct, marks: 1 }));
    await exam({ course: crs['CS-301'], title: 'CS-301 Online MCQ Quiz', type: 'midterm', date: day(0), time: new Date().toTimeString().slice(0, 5),
      dur: 15, room: 'Online', total: 10, questions, opensAt: at(-5 * 60000), closesAt: at(3 * H) });

    // Previous semester (4): published finals + results, so GPA/CGPA history exists
    const prev = [];
    for (const [k, code] of ['CS-201', 'CS-202'].entries()) {
      prev.push(await exam({ course: crs[code], title: `${code} Final`, type: 'final', date: day(-120 + k * 2), time: '09:00', dur: 180, room: 'A-101', total: 100, pub: true, resPub: true }));
    }
    for (const [i, s] of students.entries()) {
      for (const [j, examId] of prev.entries()) {
        const marks = 55 + ((i * 7 + j * 13) % 43);
        await c.query('INSERT INTO results (exam_id, student_id, marks, semester, published_at) VALUES ($1,$2,$3,4,$4)', [examId, s.id, marks, at(-100 * D)]);
      }
    }
  });
}

module.exports = { seed };

if (require.main === module) {
  seed().then(async () => {
    console.log(`Seed complete (${driverName}). Accounts:`);
    console.table([
      { role: 'admin', login: 'ADMIN-01', password: 'admin123' },
      { role: 'teacher', login: 'TCH-01', password: 'teacher123' },
      { role: 'student (paid)', login: 'FA23-BCS-001 ... 008 (008 slot opens in 2h)', password: 'student123' },
      { role: 'student (unpaid)', login: 'FA23-BCS-009, FA23-BCS-010 (defaulter)', password: 'student123' },
    ]);
    await end();
  }).catch((e) => { console.error('Seed failed:', e); process.exit(1); });
}
