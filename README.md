# QueueZero: Smart Registration & Fee Portal

**CITE 2026 Web Competition: "University Chaos"**

> Registration day without the stampede. Seats are fair, challans can't be faked, and the server stays up.

Every team got the same brief. QueueZero focuses on the three things that actually broke the old system, and it lets judges **watch** each fix work:

| Problem in the brief | What QueueZero does | Where judges can see it |
|---|---|---|
| Fastest internet wins seats | Seats are taken by a single atomic SQL update, with a waitlist and automatic promotion | **Race room** on the admin dashboard fires 50 simultaneous requests at a 5-seat course, live: always **5 / 50** |
| Fake fee challans | The verification code is an **HMAC signature** of challan number, roll number, amount and payment time, and the challan has a **QR code** that opens the verifier | `/verify` (public), or scan the QR on a paid challan |
| Records quietly edited | Payments and seat changes go into a **hash-chained ledger**. Editing any old row breaks the chain | Admin → **Fraud ledger** ("Chain intact") |
| Server crashes at 9:00 | Staggered slots, a 5 s course cache, rate limits, pagination, indexes and a **live seat feed (SSE)**, so students stop refreshing | Live seat ticker on every page, plus the slot countdown on the student dashboard |

---

## 1. Setup and run

Requirements: **Node.js 20+** only. No database install is needed: the backend runs an **embedded PostgreSQL** (PGlite) stored in `backend/data/`.
Set `DATABASE_URL` if you want a normal PostgreSQL server (Supabase, local) instead. Both drivers run the same SQL.

```bash
# 1. install
cd backend  && npm install
cd ../frontend && npm install

# 2. seed (creates schema + demo data; safe to re-run, it resets everything)
cd ../backend && npm run seed

# 3. start the API  ->  http://localhost:5050/api/health
npm start

# 4. start the web app (second terminal)  ->  http://localhost:5173
cd frontend && npm run dev
```

`npm start` also seeds automatically if the database is empty. Copy `backend/.env.example` to `backend/.env` to change secrets or ports.
The API uses port **5050** because macOS reserves port 5000 for AirPlay.

## 2. Signing in

**Portal sign-in (demo mode):** on the login page, click **Student portal** or **Admin portal**. You don't need a username or password.
You can also pick a specific seeded student from the list. Each one is labelled with the edge case it shows (unpaid, defaulter, slot not open yet).
Portal sign-in still issues a normal signed JWT, so every role check behaves exactly as it does after a password login. Turn it off with `PORTAL_LOGIN=0`.

**Password login** (bcrypt-hashed, rate-limited) still works. Use "Sign in with roll number & password":

| Role | Roll number / email | Password | Notes |
|---|---|---|---|
| Admin | `ADMIN-01` / admin@uni.edu | `admin123` | |
| Teacher | `TCH-01` | `teacher123` | seeded account (no teacher UI yet) |
| Student | `FA23-BCS-001` … `FA23-BCS-007` | `student123` | fee paid, slot open, 10–13 credits registered |
| Student | `FA23-BCS-008` | `student123` | paid, but **registration slot opens in 2 h** (staggered slot demo) |
| Student | `FA23-BCS-009` | `student123` | **fee unpaid** |
| Student | `FA23-BCS-010` | `student123` | **unpaid + fee defaulter flag**, challan overdue |

Seed data: 11 courses (CS-498 has **3 seats, 1 left**; CS-499 has **5 seats**), 1 open registration window, 6 date-sheet exams with **one deliberate room clash** (CS-305 and CS-306 in A-103), 1 online **10-question MCQ exam** for CS-301 (open now for 3 h, 15 min long), and published semester-4 results so CGPA history exists.

## 3. Load test

With the API running:

```bash
cd backend
npm run loadtest            # 50 simultaneous registrations at a fresh 5-seat course
npm run loadtest -- 200 5   # 200 requests, 5 seats
```

Expected output:

```
Prepared course RACE-101 (id 12) with 5 seats and 50 paid students.
Firing 50 simultaneous registration requests...
Rejections: { '409 Course full': 45 }
SUCCEEDED: 5 of 50  (seats: 5)
PASS: no overbooking
```

The same test runs from the UI: **Admin → Control room → Race room → "Fire all at once"**. It shows one square per request.
The test students (`LOAD-xxx`) and the course `RACE-101` live in an isolated semester 9, so they never appear in real course lists or stats.

### Why it can't overbook

```sql
UPDATE courses SET enrolled_count = enrolled_count + 1
WHERE id = $1 AND enrolled_count < total_seats
RETURNING enrolled_count;
```

This is one atomic statement. With 50 concurrent requests, the database row lock lets them through one at a time, and only the first 5 match `enrolled_count < total_seats`.
Two more safety nets sit behind it: a `CHECK (enrolled_count <= total_seats)` constraint, and a partial `UNIQUE (student_id, course_id) WHERE status <> 'dropped'` index that blocks double-click duplicates.
Each student's own row is locked (`SELECT … FOR UPDATE`) while their request runs, so two tabs can't slip past the credit limit together.

## 4. Load-handling techniques used (7)

1. **Staggered registration slots** by roll-number range. Students see their slot and a countdown, and the server refuses early requests.
2. **Pagination and filtering** on courses, students, challans and admin course lists (`?page=&limit=&search=`).
3. **Database indexes** on roll number, email, challan number, challan status, course code, `(course_id, status)` for registrations, and others (see `backend/src/schema.sql`).
4. **Course-list cache** for 5 seconds per (semester, page, search). The cache is cleared whenever a seat changes. The `X-Cache: HIT/MISS` header shows it working.
5. **Rate limiting** on login, portal sign-in, pay, register (per user) and challan verification.
6. **Lightweight responses**: the course list sends only the fields the page renders.
7. **Loading, retry and error states** on every page, plus a **live seat feed** (Server-Sent Events) so students don't hammer refresh.

## 5. Grading scale (also shown on the Results page)

| Grade | Percentage | Points |
|---|---|---|
| A | 85–100 | 4.0 |
| B+ | 80–84 | 3.5 |
| B | 70–79 | 3.0 |
| C+ | 65–69 | 2.5 |
| C | 60–64 | 2.0 |
| D | 50–59 | 1.0 |
| F | below 50 | 0.0 |

Course percentage = sum of marks ÷ sum of totals over the course's **published** exams.
Semester GPA = Σ(points × credit hours) ÷ Σ credit hours. CGPA uses the same formula over all semesters, shown as a running CGPA per semester.
GPA is computed when a page reads it, so a corrected mark updates GPA and CGPA immediately.

## 6. Judge edge cases and how to try them

| # | Case | Try it |
|---|---|---|
| 1 | Unpaid student registers | Portal → FA23-BCS-009 → Register courses → "Fee unpaid" (HTTP 402) |
| 2 | Two students, last seat | CS-498 has 1 seat left. Race room shows the general case |
| 3 | Register clicked twice | Button locks, and the server returns 409 "Already registered" (unique index) |
| 4 | Drop → waitlist promoted | Fill CS-498, join the waitlist as another student, drop as the first. The promoted student gets an inbox message |
| 5 | Student opens `/admin` | Redirected to the 403 page. The API also returns 403 |
| 6 | Another student's results or challan | No `:studentId` parameter exists: the student id always comes from the JWT. Paying someone else's challan returns 404 |
| 7 | Fake challan or wrong code | `/verify` → `CH-2026-9999` or a wrong code → **Invalid / Fake** |
| 8 | Window closed, direct API call | Admin → Window & reports → Close. `POST /api/registrations` → 403 "Registration window is closed" |
| 9 | Over 18 credit hours | FA23-BCS-005 has 13 credits. Add two 3-credit courses → 422 with the exact numbers |
| 10 | Server error | Every error comes back as JSON `{ error }`, and the UI shows a message with **Retry** instead of a blank page |
| Exam | Room clash or student clash | Admin → Exams → **Publish date sheet** is blocked by the seeded A-103 clash. Edit CS-306 to another date, then publish |
| Exam | Refresh mid-exam | The start time and deadline are stored on the server, and answers auto-save on every click |
| Exam | Late submission | Rejected after the deadline (+5 s network grace). Answers saved before the deadline are auto-graded |
| Exam | Answer key leak | `POST /exams/:id/start` never includes `correct` |
| Exam | Unregistered or unpaid student | 403 from `start`, and the date sheet shows **Exam entry blocked: fee unpaid** |

## 7. Project structure

```
backend/
  src/app.js              express app, routes, JSON error handler
  src/server.js           start + auto-seed on empty DB
  src/db.js               pg pool OR embedded PGlite, same q/one/tx helpers
  src/schema.sql          tables, constraints, indexes, audit ledger
  src/seed.js             repeatable seed (npm run seed)
  src/services.js         HMAC challan codes, hash-chained ledger, notifications, SSE seat feed
  src/middleware.js       JWT auth, role guard, rate limiter, pagination, grading, CSV
  src/routes/             auth, fees, registrations (+courses), exams, results, admin
  scripts/loadtest.js     npm run loadtest
frontend/
  src/components/ui.jsx   design system: useApi hook, states, tags, pager, confirm dialog
  src/components/Layout.jsx  shell + live seat ticker
  src/pages/public|student|admin/
```

## 8. Known limitations and what we'd do next

- The teacher role is seeded, but there is no teacher UI yet. Admins create exams and correct marks.
- The live seat feed uses in-process SSE. On several server instances this would move to Redis pub/sub, and the course cache would move to Redis too.
- Portal (password-less) sign-in is for the demo only and should be off in production (`PORTAL_LOGIN=0`).
- Student-clash detection treats "same semester" as a shared student group. With more time it would use only actual shared registrations plus elective groups.
- Payment is simulated, as the rules require. A real gateway would call a signed webhook into the same idempotent `pay` update.
- PDF download of the challan and registration slip uses the browser's print-to-PDF (print styles are included), not a server-generated PDF.
