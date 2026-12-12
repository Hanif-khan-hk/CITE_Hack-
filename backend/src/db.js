require('dotenv').config({ quiet: true });
const Database = require('better-sqlite3');

const db = new Database(process.env.DB_FILE || './data.db');
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, rollNumber TEXT UNIQUE NOT NULL, email TEXT UNIQUE NOT NULL,
  passwordHash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('student','admin','teacher')),
  semester INTEGER, department TEXT, isDefaulter INTEGER DEFAULT 0, slotStart TEXT
);
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, creditHours INTEGER NOT NULL,
  semester INTEGER NOT NULL, department TEXT, totalSeats INTEGER NOT NULL, enrolledCount INTEGER NOT NULL DEFAULT 0,
  teacherId INTEGER REFERENCES users(id),
  CHECK (enrolledCount >= 0 AND enrolledCount <= totalSeats)
);
CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY, studentId INTEGER NOT NULL REFERENCES users(id), courseId INTEGER NOT NULL REFERENCES courses(id),
  status TEXT NOT NULL CHECK(status IN ('registered','waitlisted','dropped')), createdAt TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_reg_active ON registrations(studentId, courseId) WHERE status <> 'dropped';
CREATE INDEX IF NOT EXISTS ix_reg_course ON registrations(courseId, status, id);
CREATE TABLE IF NOT EXISTS challans (
  id INTEGER PRIMARY KEY, challanNumber TEXT UNIQUE NOT NULL, studentId INTEGER NOT NULL REFERENCES users(id),
  semester INTEGER NOT NULL, amount INTEGER NOT NULL, dueDate TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('generated','paid','rejected')), paidAt TEXT, verificationCode TEXT
);
CREATE INDEX IF NOT EXISTS ix_challan_student ON challans(studentId);
CREATE TABLE IF NOT EXISTS registrationWindows (
  id INTEGER PRIMARY KEY, semester INTEGER NOT NULL, startTime TEXT NOT NULL, endTime TEXT NOT NULL, isOpen INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS exams (
  id INTEGER PRIMARY KEY, courseId INTEGER NOT NULL REFERENCES courses(id), title TEXT NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('midterm','final')), date TEXT NOT NULL, startTime TEXT NOT NULL,
  durationMinutes INTEGER NOT NULL, room TEXT NOT NULL, totalMarks INTEGER NOT NULL,
  questions TEXT NOT NULL DEFAULT '[]', opensAt TEXT, closesAt TEXT,
  isDateSheetPublished INTEGER NOT NULL DEFAULT 0, isResultPublished INTEGER NOT NULL DEFAULT 0, revised INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS examAttempts (
  id INTEGER PRIMARY KEY, examId INTEGER NOT NULL REFERENCES exams(id), studentId INTEGER NOT NULL REFERENCES users(id),
  answers TEXT NOT NULL DEFAULT '[]', startedAt TEXT NOT NULL, deadline TEXT NOT NULL, submittedAt TEXT, score INTEGER,
  status TEXT NOT NULL CHECK(status IN ('in_progress','submitted','auto_submitted')), UNIQUE(examId, studentId)
);
CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY, examId INTEGER NOT NULL REFERENCES exams(id), studentId INTEGER NOT NULL REFERENCES users(id),
  marks REAL NOT NULL, grade TEXT, semester INTEGER NOT NULL, publishedAt TEXT, UNIQUE(examId, studentId)
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, userId INTEGER NOT NULL REFERENCES users(id), message TEXT NOT NULL, createdAt TEXT NOT NULL, isRead INTEGER DEFAULT 0
);
`);

module.exports = db;
