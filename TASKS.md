# TASKS — University Chaos (CITE 2026)

**Stack:** React (Vite) + Tailwind | Node + Express | PostgreSQL on Supabase (pg) | JWT | Jest + Supertest
**Deploy:** Vercel (frontend + backend as 2 projects) · DB: Supabase
**Ports:** backend `http://localhost:5000`, frontend `http://localhost:5173`
**Guides:** [FRONTEND.md](FRONTEND.md) · [QA.md](QA.md) · demo accounts are listed in FRONTEND.md section 7
**API contract:** see [API.md](API.md) — frontend & backend MUST follow it. Change it only after telling the team.
**Workflow:** `git pull` before starting, commit small, push often. Tick boxes `[x]` in this file when done.

Folders: `backend/` (B) · `frontend/` (F) · `backend/tests/` + docs (T)

---

## Timeline (2 hours)
| Time | Backend (B) | Frontend (F) | Tester (T) |
|---|---|---|---|
| 0–15 | B1 setup + schema | F1 setup + layout | T1 test plan + Jest setup |
| 15–50 | B2 seed, B3 auth, B4 fees | F2 auth, F3 student fee/dashboard, F4 verify | T2 auth/fee tests, T3 README draft |
| 50–85 | B5 registration, B6 exams | F5 registration/my courses, F6 datesheet/exam | T4 registration tests, T5 load test |
| 85–105 | B7 results, B8 admin, B9 load | F7 results, F8 admin pages | T6 exam/result tests, manual edge cases |
| 105–120 | bug fixes | polish, mobile check | T7 screenshots, ZIP, final README |

---

## Backend — Member 1 (B)
- [x] **B1** `backend/` Express app, CORS, JSON, `.env` (PORT, JWT_SECRET), SQLite connection, schema for all tables (users, courses, registrations, challans, registrationWindows, exams, examAttempts, results, notifications). Indexes on rollNumber, challanNumber, course code.
- [x] **B2** `npm run seed` → 10 students (2 unpaid, 1 defaulter flag), 1 admin, 1 teacher, 8+ courses (2 with 3–5 seats), 1 open registration window, 6 exams in date sheet (1 deliberate clash), 1 MCQ exam with 10 questions open for a short window. Passwords hashed with bcrypt. Print accounts at the end.
- [x] **B3** Auth: `POST /api/auth/login` (roll number or email), `GET /api/auth/me`, middleware `auth` + `requireRole('admin')`. Rate limit on login.
- [x] **B4** Fees: my-challan, pay (idempotent: `UPDATE ... WHERE status='generated'`, double click = no duplicate), verify (public), admin list + filter + reject.
- [ ] **B5** Registration (most marks): check window open, fee paid, not duplicate, credit limit 18, then atomic seat update `UPDATE courses SET enrolledCount=enrolledCount+1 WHERE id=? AND enrolledCount<totalSeats` inside a transaction. Full → waitlist. Drop → promote first waitlisted. Clear error messages. Rate limit + staggered slots by roll number.
- [ ] **B6** Exams: admin create (clash check: same room overlap OR same-semester students overlap), datesheet publish, revised flag + notifications, my datesheet (only registered courses, "blocked: fee unpaid"), start (server stores startedAt, returns questions WITHOUT answers), save answers, submit (reject after deadline, auto-grade).
- [ ] **B7** Results: generated from graded attempts, publish per exam, my results, GPA/CGPA weighted by credit hours, admin per-course stats + CSV export.
- [ ] **B8** Admin: stats, courses CRUD + pagination, window open/close, registrations per course + CSV, student search.
- [ ] **B9** Load: course-list cache (5s), pagination, lightweight responses, `npm run loadtest` script (50 concurrent registers on a 5-seat course → prints exactly 5).

## Frontend — Member 2 (F)
- [ ] **F1** `frontend/` Vite + React + Tailwind + react-router. Axios instance with baseURL `http://localhost:5000/api` + JWT header. Layout with navbar/sidebar (responsive), toast for success/error.
- [ ] **F2** Login page, AuthContext (token in localStorage), `ProtectedRoute` by role, Access Denied page, Logout.
- [ ] **F3** Student Dashboard (fee status, slot, registered credits, notifications) + Fee & Challan page with Pay button (disable while loading, show verification code).
- [ ] **F4** Public Verify Challan page (challan number + code → genuine/paid/unpaid/invalid).
- [ ] **F5** Course Registration (remaining seats, Register / Join waitlist, error messages) + My Courses (drop, total credit hours, waitlist position).
- [ ] **F6** My Date Sheet (sorted, printable via `window.print()`, Revised badge, fee-blocked banner) + Take Exam (countdown from server time, autosave each answer, auto-submit at 0, survives refresh).
- [ ] **F7** My Results (per semester, grade, GPA, running CGPA, grading scale table).
- [ ] **F8** Admin: Dashboard cards, Manage Courses, Challan Management (filter, reject), Registration Window & Reports (toggle, CSV), Manage Exams & Date Sheet (create, clash error, publish), Publish Results (stats + CSV).
- [ ] **F9** Loading spinners, empty states, friendly error on server failure, mobile check.

## Testing / Docs — Member 3 (T)
- [ ] **T1** Write `backend/tests/` with Jest + Supertest (`npm test` in backend). Until backend routes are ready, write tests from API.md.
- [ ] **T2** Auth tests: login ok/wrong password, student → admin route = 403, no token = 401.
- [ ] **T3** README.md: setup commands, dummy accounts, grading scale, load-handling techniques, load test steps, known limitations.
- [ ] **T4** Registration tests: unpaid fee, window closed, duplicate register, credit limit, waitlist promotion on drop.
- [ ] **T5** Verify `npm run loadtest` prints exactly 5. Fee tests: pay twice → one payment, wrong verification code → invalid.
- [ ] **T6** Exam tests: answer key not in start response, late submit rejected, unregistered course blocked, unpaid fee blocked. Results: student can't see others' results.
- [ ] **T7** Run all 10 judge edge cases manually in the UI (PDF section 10) and log bugs in PROGRESS.md. Take 8+ screenshots into `screenshots/`. Make `.env.example`. Build ZIP `TeamID_UniversityChaos.zip` (no node_modules).
