# PROGRESS / HANDOFF

> For anyone (or any new Claude session) continuing: this file lives at docs/planning/PROGRESS.md. Read it first, then PROBLEM.md, TASKS.md, API.md, FRONTEND.md, QA.md.
> Update this file after every meaningful push: what's done, what's next, known bugs.

## Context
- Hackathon: CITE 2026 Web Competition — "University Chaos" (Smart Registration & Fee Portal). Full spec: PROBLEM.md (text) + docs/CITE_2026_Web_Competition.pdf
- Team: Backend (repo owner, working with Claude), Frontend, Tester. Time: 2 hours.
- Stack: React+Vite+Tailwind / Node+Express / PostgreSQL on Supabase (pg) / JWT / Jest+Supertest. Hosting: Vercel.
- Repo: https://github.com/Hanif-khan-hk/CITE_Hack- (moved from OHKcodes). Teammates: `git remote set-url origin https://github.com/Hanif-khan-hk/CITE_Hack-`
- Push directly to `main`. No AI co-author lines in commits.

## Backend run
```
cd backend && npm install   # put DATABASE_URL (Supabase pooler, port 6543) + JWT_SECRET in backend/.env
npm run seed && npm run dev   # http://localhost:5050/api/health  (no DATABASE_URL -> embedded PGlite)
cd frontend && npm install && npm run dev   # http://localhost:5173 (VITE_API_URL optional)
```
Files: src/schema.sql, src/db.js (pg pool: q/one/tx, snake_case->camelCase), src/seed.js, src/middleware.js (auth, requireRole, limiter, pager, grade, toCsv), src/routes/*.js, src/app.js

## Status
| Who | Done |
|---|---|
| Claude | TASKS.md, API.md, FRONTEND.md, QA.md, skeleton |
| Backend | Supabase Postgres connected + seeded from dataset (5s). Verified: 22/22 challan verify cases, CGPA 200/200 vs expected_cgpa, triple-click pay = 1 payment. B1 schema, B2 seed, B3 auth (login/me, rate limit), B4 fees (my-challan, idempotent pay, verify, admin list/reject) — smoke tested |
| Backend | B5 registration done: atomic seat UPDATE, waitlist (joinWaitlist), drop → auto-promote + notification, slot/window/fee/defaulter/duplicate/credit checks, 5s course cache, per-user rate limit. Load test: `npm run loadtest` → Succeeded 5/5 of 50 (PASS). All dataset demo users tested (unpaid, race, duplicate, 17-credit, closed window, slot, waitlist promotion, triple click). |

## MERGE 2026-12-12: frontend-by-omamah -> main
- Took the frontend branch (full React app + its backend routes: exams, admin, results, ledger, portal login, SSE seats, server-side loadtest, PGlite fallback) as base.
- Kept from main: dataset seed (backend/data), Vercel config, verify codes, grading scale. Schema made compatible (registration_windows.start_time/end_time, challans.semester+term, results.course_id/total_marks nullable for history, courses.offered default TRUE).
- Fixed: results.js includes imported history in CGPA; verify uses stored code + dataset result codes (frontend LOOK map updated); limiter(…, true) = per-user; login limit per account; course list only offered courses; loadtest uses ADMIN-001/Admin@123.
- Verified after merge (Supabase): loadtest 5/50 PASS, verify 22/22, CGPA sample 21/21, all registration edge cases, quiz start w/o answer key, tomorrow quiz blocked, datesheet publish blocked by 2 clashes, results Daniyal 3.68, frontend build OK.
- Known: SSE /courses/live will not stream on Vercel serverless (frontend should fall back to polling).

## B6/B7 verified 2026-12-12 (local + Supabase)
- Date sheet: clashing exam rejected (409), hidden until publish, publish blocked by dataset clashes until fixed, personalised + sorted, unpaid → feeBlocked, edit after publish → revised + in-app notification.
- Online exam: answer key never sent, unregistered/unpaid/not-open blocked, autosave per answer, refresh keeps deadline + answers, submit auto-graded, double submit 409, second attempt blocked, late submit 403 + auto_submitted with autosaved answers.
- Results: hidden until publish, then shown with grade; GPA/CGPA recomputed; admin per-exam stats.
- Fixed: results.course_id/total_marks nullable (exam results failed to save — CRLF had blocked the earlier schema edit); exam answer input validation (400 instead of 500).

## B8 verified 2026-12-12
- Stats, courses (pagination, search, add, duplicate code 409, seats cannot go below enrolled), students search (name/roll), challans filter/paginate/reject, registrations per course JSON + CSV, results CSV, ledger integrity OK, student -> admin 403.
- Fixed: registration window is now per semester (GET/PATCH ?semester / body.semester, response has all[] with openNow; opening a window whose dates passed extends it 7 days); admin UI shows Sem 2/4/6/8 tabs. Stats nearly-full and admin course list show offered courses only (?all=1 for catalog).

## Submission prep 2026-12-12
- README finalised (live URLs, dataset accounts/grading/edge cases, Vercel limitations, ZIP section). Root .env.example updated.
- `node scripts/make-zip.js <TeamID>` builds TeamID_UniversityChaos.zip from committed files (blocks .env/node_modules). Dataset seed verified on embedded PGlite too (no DATABASE_URL): 6.5 s, CGPA OK.
- TODO (QA): 8+ screenshots into screenshots/, commit, then run the ZIP script.

## Next up (backend)
- B6 exams + datesheet, B7 results/CGPA, B8 admin (stats, courses CRUD, window toggle, CSV, student search), B9 remaining (indexes done, cache done, loadtest done)

## DEPLOY EARLY (team decision)
- Deploy as soon as a first working version exists, then redeploy after each feature — do not leave it for the end.
- Plan: 2 Vercel projects from this repo. Backend: root `backend` (api/index.js + vercel.json), env DATABASE_URL, JWT_SECRET. Frontend: root `frontend`, env VITE_API_URL=<backend-url>/api. DB: Supabase (run `npm run seed` locally once against it).
- LIVE BACKEND: https://cite-hack-api.vercel.app/api  (auto-deploys on push to main; health: /api/health; live load test PASS 5/5)
- LIVE FRONTEND: https://cite-hack.vercel.app  (Vercel project root `frontend`, env VITE_API_URL=https://cite-hack-api.vercel.app/api, auto-deploys on push)
- Supabase project ref pzxnwqcvysaljlcokuzx (region ap-southeast-1, pooler 6543) — DB seeded. DATABASE_URL lives only in backend/.env (share privately with team, never commit).

## Notes
- DATA: official dataset (Desktop UniversityChaos_Dataset.zip) copied to backend/data/*.json; seed.js loads it (bulk json_to_recordset inserts). Accounts + scenarios: backend/data/README.md, FRONTEND.md §7.
- Seed shifts registration timestamps (windows, slots, paidAt, dueDate) so sem 6/8 slots are open today; SEED_KEEP_DATES=1 disables.
- Schema adapted to dataset: users.program/slot_start/slot_end, courses.offered (44 catalog courses, 24 offered), challans.term, results.exam_id nullable + course_id/grade_points.
- Verify codes: GENUINE_PAID / INVALID_CODE / UNPAID / REJECTED / NOT_FOUND.

## Known bugs / blockers
- none yet

- UI/UX round 2: page transitions (staggered rise), semester journey stepper on student dashboard, animated CGPA ring + credits bar, count-up stats (admin too), seat strips green/amber/red.
- Live DB reseeded 2026-12-12; 20 screenshots in screenshots/ (generated from live site). Remaining: Team ID -> node scripts/make-zip.js <TeamID>.
- Automated tests: backend/tests/api.test.js (node:test, no deps), npm test → 7/7 pass on throwaway PGlite.
- README: 'How we solved the brief' section (corrected HMAC/live-feed wording).
- 2026-12-12: SUBMITTED (Google Form: names, repo, docs/T-063_QueueZero_Brief.pdf, live link). Live DB clean. Before any judge demo: avoid test data on live; reseed with 'cd backend && npm run seed' if needed.
