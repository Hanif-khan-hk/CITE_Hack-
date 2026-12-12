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

## 3. Seed data to rely on
- Admin `ADMIN-01`/admin123, Teacher `TCH-01`/teacher123
- Students `FA23-BCS-001`…`008` (fee paid; **008 has a future registration slot → gets "Your slot starts at…"**; 001–008 already registered in CS-301/302/303 = 10 credits), `009`, `010` (unpaid; 010 = defaulter), password student123
- Course `CS-499` has 5 seats (load test), `CS-498` has 3 seats
- Registration window is OPEN; 6 exams in date sheet with 1 clash; 1 MCQ exam (10 questions) open now

## 4. Test files to write (tick when passing)
- [ ] `auth.test.js` — login ok, wrong password 401, no token 401, student → `/api/admin/stats` 403
- [ ] `fees.test.js` — pay twice → same challan/one payment; verify wrong code → invalid; verify unknown number → invalid; student can't pay another student's challan (403/404)
- [ ] `registration.test.js` — unpaid (009) → "Fee unpaid"; duplicate register → 409; credit limit; window closed (admin closes via PATCH /admin/window) → error; 3 students fill CS-498, 4th waitlisted, one drops → 4th promoted
- [ ] `concurrency.test.js` — 50 parallel `POST /registrations` on CS-499 with different students (`Promise.all`) → exactly 5 registered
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
