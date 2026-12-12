# QueueZero: Smart Registration & Fee Portal

**CITE 2026 Web Competition: "University Chaos"**

> Registration day without the stampede. Seats are fair, challans can't be faked, and the server stays up.

Every team got the same brief. QueueZero focuses on the three things that actually broke the old system, and it lets judges **watch** each fix work:

| Problem in the brief | What QueueZero does | Where judges can see it |
|---|---|---|
| Fastest internet wins seats | Seats are taken by a single atomic SQL update, with a waitlist and automatic promotion | **Race room** on the admin dashboard fires 50 simultaneous requests at a 5-seat course, live: always **5 / 50** |
| Fake fee challans | Every paid challan has a unique number and a server-issued verification code (new payments get an **HMAC signature** of challan number, roll number, amount and payment time; dataset challans keep their official codes). The challan has a **QR code** that opens the verifier | `/verify` (public): GENUINE_PAID / INVALID_CODE / UNPAID / REJECTED / NOT_FOUND — passes all 22 dataset test cases |
| Records quietly edited | Payments and seat changes go into a **hash-chained ledger**. Editing any old row breaks the chain | Admin → **Fraud ledger** ("Chain intact") |
| Server crashes at 9:00 | Staggered slots, a 5 s course cache, rate limits, pagination, indexes and a **live seat feed** (SSE where the server can stream, 4 s polling of one cached endpoint on Vercel), so students stop refreshing | Live seat ticker on every page, plus the slot countdown on the student dashboard |

**Live demo:** frontend https://cite-hack.vercel.app · API https://cite-hack-api.vercel.app/api (health: `/api/health`) · database: Supabase PostgreSQL.

---

## How we solved the brief

**1. Unfair seats (fastest internet wins)** · `routes/registrations.js` → `POST /api/registrations`
- The seat is taken in **one statement**: `UPDATE courses SET enrolled_count = enrolled_count + 1 WHERE id = $1 AND enrolled_count < total_seats`. The database serialises these, so a 5-seat course gives exactly 5 seats. (Read-then-write lets two students both see "1 seat left".)
- Safety nets in `schema.sql`: `CHECK (enrolled_count <= total_seats)` and a partial unique index so a double-click can't register the same student twice.
- **Waitlist:** a full course offers a queue. When someone drops, the first eligible student is promoted **in the same transaction** and gets an Inbox message.
- **Proof:** `npm run loadtest` prints `SUCCEEDED: 5 of 50`. The **Race room** on the admin dashboard runs it live. `npm test` also asserts 30 → 5.

**2. Registered without paying** · `eligibility()` in `registrations.js`, exam checks in `exams.js`
- Before any seat: window open → slot started → challan paid (`402 FEE_UNPAID`) → not a defaulter → course offered for the student's semester → 18-credit limit (`Credit limit exceeded: you have 16 credit hours, X adds 3`).
- Each failure has its own message, and the same fee rule blocks exams ("Exam entry blocked" on the date sheet). All checks run on the server, so calling the API directly does not get around them.

**3. Fake fee challans** · `services.js` (`challanCode`), `routes/fees.js`
- **Server-issued verification code:** every new payment gets an HMAC-signed code (challan number, roll number, amount, semester, payment time) generated on the server and stored with the challan. A forged paper challan cannot know it, and the public **Verify** page checks the code against university records. All 22 official test cases pass.
- **Public `/verify`:** GENUINE_PAID / UNPAID / REJECTED / INVALID_CODE / NOT_FOUND. The QR code on each paid challan opens it already filled in.
- **No double payment:** one conditional update (`WHERE status = 'generated'`), so double-clicks and refreshes pay once and see one code.
- **Fraud ledger:** every payment, rejection, seat change and window change is chained to the previous entry with SHA-256. Admin → Fraud ledger re-checks the chain and shows where it broke if a past row was edited.

**4. Server crashes at 9:00** · see [section 4](#4-load-handling-techniques-used-7): staggered slots, 5 s course cache, rate limits, pagination, indexes, lean responses and the live seat feed.

| Other required module | Where | How |
|---|---|---|
| Login and roles | `routes/auth.js`, `middleware.js` | bcrypt passwords, JWT, role check on every admin route (403), a 403 page for students typing admin URLs |
| Date sheet and clash check | `routes/exams.js` | rejects room or student overlaps, publishing blocked until clashes are fixed, edits after publishing mark the exam REVISED and notify students |
| Online exam | `exams.js`, `TakeExam.jsx` | start time and deadline stored on the server (refresh-proof), autosave, auto-submit at 00:00, late submissions rejected, correct answers never sent to the browser |
| Results and CGPA | `routes/results.js` | credit-weighted GPA, CGPA recomputed on every view (matches `expected_cgpa.json`), students see only their own results, admin stats and CSV |
| Admin dashboard | `routes/admin.js` | stats, course add/edit, per-semester window open/close, registration lists with CSV, student search, Race room, Fraud ledger |

**In one line:** every team builds the same pages, but QueueZero lets judges *watch* each fix work: **5 / 50** in the Race room, **INVALID_CODE** on the verify page, and **Chain intact** in the fraud ledger.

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
| Admin | `ADMIN-001` / admin@cite.test | `Admin@123` | full access |
| Teacher | `TCH-001` | `Teacher@123` | creates exams |
| Student | `FA24-BCS-001` Ayesha | `Student@123` | sem 6, paid, in CSC361 + CSC362 — happy path |
| Student | `FA24-BCS-002` Hamza | `Student@123` | sem 6, paid — races for the last CSC363 seat |
| Student | `FA24-BCS-003` Sana | `Student@123` | sem 6, **fee unpaid** → registration/exam blocked |
| Student | `FA24-BSE-001` Usman | `Student@123` | already in CSC363 → duplicate test |
| Student | `FA24-BAI-002` Bilal | `Student@123` | 17 credits → CSC363 fails the 18-credit limit |
| Student | `FA25-BCS-001` Maryam | `Student@123` | sem 4, paid, **sem 4 window closed** |
| Student | `FA25-BCS-002` Noor | `Student@123` | sem 4, unpaid + defaulter |
| Student | `FA23-BCS-001` Daniyal | `Student@123` | sem 8, CGPA 3.68 — results demo |
| Student | `FA26-BCS-001` Iqra | `Student@123` | sem 2, registration slot not open yet (staggered slots) |

Seed data = the **official UniversityChaos dataset** in `backend/data/` (see its README): 202 users (passwords bcrypt-hashed at seed time), 24 offered courses + 20 catalog courses, 200 challans (151 paid / 42 unpaid / 7 rejected), 77 registrations, 4 registration windows (sem 4 closed), staggered slots, 24 date-sheet finals with deliberate clashes (CSC241/CSC361 room LH-2; CSC362/CSC365 same time), 3 MCQ quizzes (CSC361 open now, CSC362 opens tomorrow, CSC241 closed) and 4,220 published past results for CGPA. Registration timestamps are shifted at seed time so semester 6/8 slots are open today (`SEED_KEEP_DATES=1` keeps original dates). Verified: 22/22 challan verification cases and expected CGPA match the dataset.

## 3. Load test

With the API running:

```bash
cd backend
npm test                    # 7 API tests on a throwaway DB: 22 fake-challan cases, CGPA, unpaid block, triple-click pay, 30→5 seat race, 403/401, ledger chain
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

Against the deployed API: `API_URL=https://cite-hack-api.vercel.app/api npm run loadtest` (same result: 5 of 50).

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
7. **Loading, retry and error states** on every page, plus a **live seat feed** so students don't hammer refresh: Server-Sent Events where the server can stream, and on Vercel a 4 s poll of one 2 s-cached endpoint (paused in background tabs). One shared connection per tab, however many components show seats.

## 5. Grading scale (also shown on the Results page)

From the official dataset (`backend/data/grading_scale.json`):

| Grade | Percentage | Points |
|---|---|---|
| A | 85–100 | 4.0 |
| A- | 80–84 | 3.67 |
| B+ | 75–79 | 3.33 |
| B | 70–74 | 3.0 |
| B- | 65–69 | 2.67 |
| C+ | 60–64 | 2.33 |
| C | 55–59 | 2.0 |
| D | 50–54 | 1.0 |
| F | below 50 | 0.0 |

Past semesters come from the dataset's published results history (4,220 rows); new semester results come from graded exams once the admin publishes them.
Course percentage = sum of marks ÷ sum of totals over the course's **published** exams. Our CGPA matches the dataset's `expected_cgpa.json` for all 200 students.
Semester GPA = Σ(points × credit hours) ÷ Σ credit hours. CGPA uses the same formula over all semesters, shown as a running CGPA per semester.
GPA is computed when a page reads it, so a corrected mark updates GPA and CGPA immediately.

## 6. Judge edge cases and how to try them

| # | Case | Try it |
|---|---|---|
| 1 | Unpaid student registers | `FA24-BCS-003` → Register courses → "Fee unpaid" (HTTP 402) |
| 2 | Two students, last seat | CSC363 has 3 seats, 2 taken: `FA24-BCS-001` and `FA24-BCS-002` register at the same moment → exactly 1 succeeds, the other gets "Course full" + waitlist option |
| 3 | Register clicked twice | Button locks, and the server returns 409 "Already registered" (unique index). `FA24-BSE-001` is already in CSC363 |
| 4 | Drop → waitlist promoted | The CSC363 loser joins the waitlist; the winner drops → the waitlisted student is registered automatically and gets an inbox message |
| 5 | Student opens `/admin` | Redirected to the 403 page. The API also returns 403 |
| 6 | Another student's results or challan | No `:studentId` parameter exists: the student id always comes from the JWT. Paying someone else's challan returns 404 |
| 7 | Fake challan or wrong code | `/verify` → `CH-2027S-99999` → **NOT_FOUND**; a real number with a wrong code → **INVALID_CODE** (all 22 cases in `backend/data/challan_verification_tests.json` pass) |
| 8 | Window closed, direct API call | `FA25-BCS-001` (semester 4 window closed) → 403. Admin → Window & reports → pick a semester → Close/Open |
| 9 | Over 18 credit hours | `FA24-BAI-002` has 17 credits → adding CSC363 (3 cr) → 422 with the exact numbers |
| 10 | Server error | Every error comes back as JSON `{ error }`, and the UI shows a message with **Retry** instead of a blank page |
| Slot | Staggered slot not open | `FA26-BCS-001` (semester 2) → "Your registration slot starts at …" |
| Exam | Room clash or student clash | Admin → Exams → **Publish date sheet** is blocked by the dataset clashes (CSC241/CSC361 room LH-2; CSC362/CSC365 same time). Move one of each pair, then publish. Later edits mark the entry **Revised** and notify students |
| Exam | Quiz windows | CSC361 quiz is open now (`FA24-BCS-001`); CSC362 quiz opens tomorrow and CSC241 quiz has closed → start is rejected |
| Exam | Refresh mid-exam | The start time and deadline are stored on the server, and answers auto-save on every click |
| Exam | Late submission | Rejected after the deadline (+5 s network grace). Answers saved before the deadline are auto-graded |
| Exam | Answer key leak | `POST /exams/:id/start` never includes `correct` |
| Exam | Unregistered or unpaid student | 403 from `start`, and the date sheet shows **Exam entry blocked: fee unpaid** |

## 7. Submission ZIP

```bash
node scripts/make-zip.js <TeamID>     # -> TeamID_UniversityChaos.zip in the repo root
```

It packs the committed files only (backend/, frontend/, screenshots/, docs/, README.md, .env.example) — never `node_modules`, `.env`, `dist` or the local PGlite data — and warns if there are uncommitted changes or fewer than 8 screenshots.

## 8. Project structure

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

## 9. Known limitations and what we would do next

- **Deployed on Vercel serverless:** SSE cannot stream there, so the live seat feed automatically falls back to polling `GET /courses/seats` every 4 s (2 s server cache, paused while the tab is hidden); in-memory rate limits and the 5 s cache are per function instance. On a single long-running server (or with Redis) both work fully.
- Registration timestamps from the dataset (January 2027) are shifted at seed time so the demo works today; exam dates (May 2027) are kept as given.

- The teacher role is seeded, but there is no teacher UI yet. Admins create exams and correct marks.
- The live seat feed uses in-process SSE. On several server instances this would move to Redis pub/sub, and the course cache would move to Redis too.
- Portal (password-less) sign-in is for the demo only and should be off in production (`PORTAL_LOGIN=0`).
- Student-clash detection treats "same semester" as a shared student group. With more time it would use only actual shared registrations plus elective groups.
- Payment is simulated, as the rules require. A real gateway would call a signed webhook into the same idempotent `pay` update.
- PDF download of the challan and registration slip uses the browser's print-to-PDF (print styles are included), not a server-generated PDF.
