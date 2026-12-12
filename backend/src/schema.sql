-- University Chaos schema (PostgreSQL / Supabase). Column names are snake_case; the API returns camelCase.
DROP TABLE IF EXISTS audit_log, notifications, results, exam_attempts, exams, registration_windows, challans, registrations, courses, users CASCADE;

CREATE TABLE users (
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, roll_number TEXT UNIQUE NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('student','admin','teacher')),
  semester INT, department TEXT, program TEXT, is_defaulter BOOLEAN NOT NULL DEFAULT FALSE, slot_start TIMESTAMPTZ, slot_end TIMESTAMPTZ
);
CREATE INDEX ix_users_name ON users (lower(name));
CREATE INDEX ix_users_role ON users (role, semester);

CREATE TABLE courses (
  id SERIAL PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, credit_hours INT NOT NULL,
  semester INT NOT NULL, department TEXT, total_seats INT NOT NULL DEFAULT 0, enrolled_count INT NOT NULL DEFAULT 0,
  offered BOOLEAN NOT NULL DEFAULT TRUE, -- offered this term (catalog-only past courses are FALSE)
  teacher_id INT REFERENCES users(id),
  CHECK (enrolled_count >= 0 AND enrolled_count <= total_seats)
);
CREATE INDEX ix_courses_semester ON courses (semester, offered);

CREATE TABLE registrations (
  id SERIAL PRIMARY KEY, student_id INT NOT NULL REFERENCES users(id), course_id INT NOT NULL REFERENCES courses(id),
  status TEXT NOT NULL CHECK (status IN ('registered','waitlisted','dropped')), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- A student can have only one active (registered/waitlisted) row per course: blocks double-click duplicates at DB level
CREATE UNIQUE INDEX ux_reg_active ON registrations (student_id, course_id) WHERE status <> 'dropped';
CREATE INDEX ix_reg_course ON registrations (course_id, status, id);

CREATE TABLE challans (
  id SERIAL PRIMARY KEY, challan_number TEXT UNIQUE NOT NULL, student_id INT NOT NULL REFERENCES users(id),
  semester INT, term TEXT NOT NULL DEFAULT 'Spring 2027', amount INT NOT NULL, due_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('generated','paid','rejected')), paid_at TIMESTAMPTZ, verification_code TEXT
);
CREATE INDEX ix_challans_student ON challans (student_id);
CREATE INDEX ix_challans_status ON challans (status);

CREATE TABLE registration_windows (
  id SERIAL PRIMARY KEY, semester INT UNIQUE NOT NULL, start_time TIMESTAMPTZ NOT NULL, end_time TIMESTAMPTZ NOT NULL, is_open BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE exams (
  id SERIAL PRIMARY KEY, course_id INT NOT NULL REFERENCES courses(id), title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('midterm','final','quiz')), date DATE NOT NULL, start_time TIME NOT NULL,
  duration_minutes INT NOT NULL, room TEXT NOT NULL, total_marks INT NOT NULL,
  questions JSONB NOT NULL DEFAULT '[]', opens_at TIMESTAMPTZ, closes_at TIMESTAMPTZ,
  is_date_sheet_published BOOLEAN NOT NULL DEFAULT FALSE, is_result_published BOOLEAN NOT NULL DEFAULT FALSE, revised BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE exam_attempts (
  id SERIAL PRIMARY KEY, exam_id INT NOT NULL REFERENCES exams(id), student_id INT NOT NULL REFERENCES users(id),
  answers JSONB NOT NULL DEFAULT '{}', started_at TIMESTAMPTZ NOT NULL, deadline TIMESTAMPTZ NOT NULL, submitted_at TIMESTAMPTZ, score NUMERIC,
  status TEXT NOT NULL CHECK (status IN ('in_progress','submitted','auto_submitted')), UNIQUE (exam_id, student_id)
);

CREATE TABLE results (
  id SERIAL PRIMARY KEY, exam_id INT REFERENCES exams(id), -- NULL for imported past-semester history
  student_id INT NOT NULL REFERENCES users(id), course_id INT REFERENCES courses(id), -- set for imported history; exam results use exams.course_id
  marks NUMERIC NOT NULL, total_marks NUMERIC, grade TEXT, grade_points NUMERIC, semester INT NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT FALSE, published_at TIMESTAMPTZ, UNIQUE (exam_id, student_id)
);
CREATE INDEX ix_results_student ON results (student_id, semester);

CREATE INDEX ix_exams_course ON exams (course_id);

CREATE TABLE notifications (
  id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id), kind TEXT NOT NULL DEFAULT 'info', message TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), is_read BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX ix_notif_user ON notifications (user_id, id DESC);

-- Append-only, hash-chained ledger of money and seat events. Each row stores the hash of the previous row,
-- so editing or deleting any past row breaks the chain and /api/admin/ledger/verify reports it.
CREATE TABLE audit_log (
  id SERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), actor_id INT, action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}', prev_hash TEXT NOT NULL, hash TEXT NOT NULL
);
