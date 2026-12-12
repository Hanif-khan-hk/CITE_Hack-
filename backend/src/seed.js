const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('./db');

const iso = (msFromNow) => new Date(Date.now() + msFromNow).toISOString();
const day = (n) => iso(n * 86400000).slice(0, 10);
const H = 3600000;

function seed() {
  const tables = ['notifications', 'results', 'examAttempts', 'exams', 'registrationWindows', 'challans', 'registrations', 'courses', 'users'];
  db.transaction(() => tables.forEach((t) => db.prepare(`DELETE FROM ${t}`).run()))();

  const hash = (p) => bcrypt.hashSync(p, 8);
  const studentHash = hash('student123');
  const addUser = db.prepare(`INSERT INTO users (name, rollNumber, email, passwordHash, role, semester, department, isDefaulter, slotStart)
    VALUES (@name, @rollNumber, @email, @passwordHash, @role, @semester, @department, @isDefaulter, @slotStart)`);
  const addCourse = db.prepare(`INSERT INTO courses (code, title, creditHours, semester, department, totalSeats, enrolledCount, teacherId)
    VALUES (?, ?, ?, ?, 'CS', ?, 0, ?)`);
  const addReg = db.prepare(`INSERT INTO registrations (studentId, courseId, status, createdAt) VALUES (?, ?, 'registered', ?)`);
  const addExam = db.prepare(`INSERT INTO exams (courseId, title, type, date, startTime, durationMinutes, room, totalMarks, questions, opensAt, closesAt, isDateSheetPublished, isResultPublished)
    VALUES (@courseId, @title, @type, @date, @startTime, @durationMinutes, @room, @totalMarks, @questions, @opensAt, @closesAt, @pub, @resPub)`);

  db.transaction(() => {
    addUser.run({ name: 'Admin Officer', rollNumber: 'ADMIN-01', email: 'admin@uni.edu', passwordHash: hash('admin123'), role: 'admin', semester: null, department: 'CS', isDefaulter: 0, slotStart: null });
    const teacherId = addUser.run({ name: 'Dr. Sara Malik', rollNumber: 'TCH-01', email: 'teacher@uni.edu', passwordHash: hash('teacher123'), role: 'teacher', semester: null, department: 'CS', isDefaulter: 0, slotStart: null }).lastInsertRowid;

    const names = ['Ali Raza', 'Ayesha Khan', 'Bilal Ahmed', 'Fatima Noor', 'Hamza Tariq', 'Zainab Shah', 'Usman Javed', 'Mariam Iqbal', 'Saad Qureshi', 'Hira Abbasi'];
    const students = names.map((name, i) => {
      const n = String(i + 1).padStart(3, '0');
      // Staggered slots: 001-007 already open, 008 gets a future slot (to demo early-access blocking), 009-010 open
      const slotStart = i === 7 ? iso(2 * H) : iso(-H);
      return addUser.run({ name, rollNumber: `FA23-BCS-${n}`, email: `bcs${n}@student.uni.edu`, passwordHash: studentHash, role: 'student', semester: 5, department: 'CS', isDefaulter: i === 9 ? 1 : 0, slotStart }).lastInsertRowid;
    });

    const c = {};
    [
      ['CS-301', 'Software Engineering', 3, 5, 40], ['CS-302', 'Database Systems', 4, 5, 40], ['CS-303', 'Operating Systems', 3, 5, 40],
      ['CS-304', 'Computer Networks', 3, 5, 40], ['CS-305', 'Artificial Intelligence', 3, 5, 40], ['CS-306', 'Web Engineering', 3, 5, 40],
      ['CS-498', 'Cloud Computing', 3, 5, 3], ['CS-499', 'Blockchain Fundamentals', 3, 5, 5],
      ['CS-201', 'Data Structures', 3, 4, 50], ['CS-202', 'Discrete Mathematics', 3, 4, 50],
    ].forEach(([code, title, cr, sem, seats]) => { c[code] = addCourse.run(code, title, cr, sem, seats, teacherId).lastInsertRowid; });

    // Challans: 001-008 paid, 009-010 unpaid
    students.forEach((sid, i) => {
      const paid = i < 8;
      db.prepare(`INSERT INTO challans (challanNumber, studentId, semester, amount, dueDate, status, paidAt, verificationCode) VALUES (?, ?, 5, 85000, ?, ?, ?, ?)`)
        .run(`CH-2026-${String(1001 + i)}`, sid, day(10), paid ? 'paid' : 'generated', paid ? iso(-2 * 86400000) : null, paid ? crypto.randomBytes(4).toString('hex').toUpperCase() : null);
    });

    // Paid students 001-008 pre-registered in CS-301, CS-302, CS-303 (10 credit hours)
    for (const code of ['CS-301', 'CS-302', 'CS-303']) {
      students.slice(0, 8).forEach((sid) => addReg.run(sid, c[code], iso(-86400000)));
      db.prepare('UPDATE courses SET enrolledCount = 8 WHERE id = ?').run(c[code]);
    }

    db.prepare(`INSERT INTO registrationWindows (semester, startTime, endTime, isOpen) VALUES (5, ?, ?, 1)`).run(iso(-86400000), iso(7 * 86400000));

    // Date sheet: 6 midterms, unpublished. Deliberate clash: CS-305 and CS-306 same room, same date & time.
    const ds = [['CS-301', 3, '09:00', 'A-101'], ['CS-302', 4, '09:00', 'A-102'], ['CS-303', 5, '09:00', 'A-101'],
      ['CS-304', 6, '13:00', 'B-201'], ['CS-305', 7, '09:00', 'A-103'], ['CS-306', 7, '10:00', 'A-103']];
    ds.forEach(([code, d, t, room]) => addExam.run({ courseId: c[code], title: `${code} Midterm`, type: 'midterm', date: day(d), startTime: t, durationMinutes: 120, room, totalMarks: 50, questions: '[]', opensAt: null, closesAt: null, pub: 0, resPub: 0 }));

    // Online MCQ exam for CS-301, open now for 3 hours, 15-minute duration
    const q = [
      ['HTTP status for "Not Found"?', ['200', '301', '404', '500'], 2], ['SQL keyword to remove duplicates?', ['UNIQUE', 'DISTINCT', 'GROUP', 'ONLY'], 1],
      ['Which is NOT an SDLC model?', ['Waterfall', 'Spiral', 'Agile', 'Bubble'], 3], ['Big-O of binary search?', ['O(n)', 'O(log n)', 'O(1)', 'O(n^2)'], 1],
      ['Git command to upload commits?', ['pull', 'fetch', 'push', 'clone'], 2], ['Which is a NoSQL DB?', ['MySQL', 'MongoDB', 'PostgreSQL', 'SQLite'], 1],
      ['UML diagram for object interactions over time?', ['Class', 'Sequence', 'Use case', 'Deployment'], 1], ['JWT stands for?', ['Java Web Token', 'JSON Web Token', 'JSON Wide Type', 'Joint Web Tool'], 1],
      ['Testing individual functions is called?', ['Unit testing', 'System testing', 'Acceptance testing', 'Load testing'], 0], ['REST verb to partially update?', ['GET', 'POST', 'PATCH', 'TRACE'], 2],
    ].map(([text, options, correct], i) => ({ id: i + 1, text, options, correct, marks: 1 }));
    const now = new Date();
    addExam.run({ courseId: c['CS-301'], title: 'CS-301 Online MCQ Quiz', type: 'midterm', date: now.toISOString().slice(0, 10), startTime: now.toTimeString().slice(0, 5), durationMinutes: 15, room: 'Online', totalMarks: 10, questions: JSON.stringify(q), opensAt: iso(-5 * 60000), closesAt: iso(3 * H), pub: 0, resPub: 0 });

    // Previous semester (4): published finals + results, so GPA/CGPA can be shown
    const prev = ['CS-201', 'CS-202'].map((code) => addExam.run({ courseId: c[code], title: `${code} Final`, type: 'final', date: day(-120), startTime: '09:00', durationMinutes: 180, room: 'A-101', totalMarks: 100, questions: '[]', opensAt: null, closesAt: null, pub: 1, resPub: 1 }).lastInsertRowid);
    students.forEach((sid, i) => prev.forEach((examId, j) => {
      const marks = 55 + ((i * 7 + j * 13) % 43);
      db.prepare('INSERT INTO results (examId, studentId, marks, grade, semester, publishedAt) VALUES (?, ?, ?, NULL, 4, ?)').run(examId, sid, marks, iso(-100 * 86400000));
    }));
  })();
}

module.exports = { seed };

if (require.main === module) {
  seed();
  console.log('Seed complete. Accounts:');
  console.table([
    { role: 'admin', login: 'ADMIN-01', password: 'admin123' },
    { role: 'teacher', login: 'TCH-01', password: 'teacher123' },
    { role: 'student (paid)', login: 'FA23-BCS-001 ... 008 (008 slot opens in 2h)', password: 'student123' },
    { role: 'student (unpaid)', login: 'FA23-BCS-009, FA23-BCS-010 (defaulter)', password: 'student123' },
  ]);
}
