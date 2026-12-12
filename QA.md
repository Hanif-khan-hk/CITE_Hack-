# QA / TESTING GUIDE (Member 3)

Read first: [PROBLEM.md](PROBLEM.md) (official spec), [API.md](API.md) and your tasks T1–T7 in [TASKS.md](TASKS.md).
You own: `backend/tests/`, `README.md`, `screenshots/`, final ZIP. `git pull` often.

## 1. Backend structure (so your tests can import it)
```
backend/
  src/app.js        exports the Express app (no listen)
  src/server.js     app.listen(PORT)
  src/db.js         Postgres pool (Supabase) from process.env.DATABASE_URL — exports { q, one, tx, pool }
  src/schema.sql    tables (snake_case columns, API returns camelCase)
  src/seed.js       exports async seed() (drops + recreates schema); `npm run seed`
  scripts/loadtest.js   `npm run loadtest` (server must be running)
  tests/*.test.js   ← YOUR files
```

## 2. Test setup
Backend member creates `backend/package.json`. After pulling it:
```bash
cd backend
npm install
npm install -D jest supertest
```
In `package.json` scripts: `"test": "jest --runInBand"`.

Tests run against the Supabase DB in `backend/.env` (ask backend member for DATABASE_URL — never commit it). Each file re-seeds, so run with --runInBand. Every test file starts like this:
```js
require('dotenv').config();
process.env.JWT_SECRET = 'test';
const request = require('supertest');
const app = require('../src/app');
const { seed } = require('../src/seed');
beforeAll(() => seed(), 30000);
afterAll(() => require('../src/db').pool.end());
const login = async (id, pw) => (await request(app).post('/api/auth/login').send({ identifier: id, password: pw })).body.token;
```

## 3. Seed data to rely on (official dataset in backend/data)
| Role | Login (roll number or email) | Password | Situation |
|---|---|---|---|
| Admin | `ADMIN-001` / admin@cite.test | Admin@123 | full access |
| Teacher | `TCH-001` | Teacher@123 | creates exams |
| Student | `FA24-BCS-001` Ayesha | Student@123 | sem 6, paid, in CSC361+CSC362 — happy path |
| Student | `FA24-BCS-002` Hamza | Student@123 | sem 6, paid — races for last CSC363 seat |
| Student | `FA24-BCS-003` Sana | Student@123 | sem 6, **unpaid** → register/exam blocked |
| Student | `FA24-BSE-001` Usman | Student@123 | already in CSC363 → duplicate test |
| Student | `FA24-BAI-002` Bilal | Student@123 | has 17 credits → CSC363 fails 18-credit limit |
| Student | `FA25-BCS-001` Maryam | Student@123 | sem 4, paid, **sem 4 window closed** |
| Student | `FA25-BCS-002` Noor | Student@123 | sem 4, unpaid + defaulter |
| Student | `FA23-BCS-001` Daniyal | Student@123 | sem 8, CGPA 3.68 — results demo |
| Student | `FA26-BCS-001` Iqra | Student@123 | sem 2, slot not yet open (staggered slot demo) |

Full dataset + scenarios: [backend/data/README.md](backend/data/README.md). 200 students total.

Built-in scenarios (details in backend/data/README.md):
- CSC363: 3 seats, 2 taken → concurrent requests, exactly 1 succeeds
- CSC366: 5 seats (1 taken), CSC485: 4 seats (0 taken) → load test with ~50 paid sem-6/8 students, only remaining seats fill
- `backend/data/challan_verification_tests.json`: 22 cases with expectedResult — loop over them in fees.test.js
- `backend/data/expected_cgpa.json`: correct CGPA per student — compare with GET /results/cgpa
- Date sheet clashes: CSC241 & CSC361 room LH-2; CSC362 & CSC365 same time (sem 6)
- Online quizzes: CSC361 open now, CSC362 opens tomorrow (start → reject), CSC241 already closed (start → reject)
- Registration dates are shifted at seed time so sem 6/8 slots are open now and sem 2/4 slots are in the future.

## 4. Test files to write (tick when passing)
- [ ] `auth.test.js` — login ok, wrong password 401, no token 401, student → `/api/admin/stats` 403
- [ ] `fees.test.js` — pay twice → same challan/one payment; verify wrong code → invalid; verify unknown number → invalid; student can't pay another student's challan (403/404)
- [ ] `registration.test.js` — unpaid (FA24-BCS-003) → "Fee unpaid"; duplicate register → 409; credit limit; window closed (admin closes via PATCH /admin/window) → error; CSC363 last seat → next student waitlisted, one drops → waitlisted promoted
- [ ] `concurrency.test.js` — ~50 parallel `POST /registrations` on CSC366 from different paid sem-6/8 students (`Promise.all`) → exactly 4 more registered (5 seats, 1 taken)
- [ ] `exams.test.js` — start response has no `correct`/`answer` field; unregistered course → 403; unpaid → 403; submit after deadline → 403; second attempt blocked
- [ ] `results.test.js` — student only sees own results; unpublished results hidden; GPA uses credit hours

## 5. Manual judge checklist (do in UI near the end, log bugs in PROGRESS.md)
1. Unpaid student registers 2. Last seat race 3. Double-click Register 4. Drop → waitlist promotion 5. Student types `/admin` URL 6. Student views other's results/challan 7. Fake challan number / wrong code 8. Window closed + direct API call 9. Credit limit 10. Stop backend → frontend shows friendly error
Exams: room clash, student clash, refresh mid-exam, late submit, unregistered exam, unpaid exam, answer key request.

## 6. Final deliverables (last 15 min)
- `screenshots/` — 8+: login, student dashboard, fee/challan, verify challan, registration, date sheet, exam, results, admin dashboard, challans, exams.
- `README.md` — install/seed/start commands, demo accounts, grading scale, load-test command + expected output (`Succeeded: 5`), load techniques used, known limitations.
- ZIP: `TeamID_UniversityChaos.zip` with backend/, frontend/, screenshots/, .env.example, README.md — **no node_modules, no .db file**.

## 7. Prompt for your AI assistant
> I am the QA member in a hackathon. Read PROBLEM.md, QA.md, API.md and TASKS.md in this repo. Write Jest + Supertest tests in `backend/tests/` following QA.md exactly. Commit and push to main after each test file, and tick the box in QA.md.
