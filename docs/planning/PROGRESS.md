# PROGRESS / HANDOFF

> For anyone (or any new Claude session) continuing: read this file first, then TASKS.md, API.md, FRONTEND.md, QA.md.
> Update this file after every meaningful push: what's done, what's next, known bugs.

## Context
- Hackathon: CITE 2026 Web Competition — "University Chaos" (Smart Registration & Fee Portal). Full spec PDF: D:\Desktop\CITE_2026_Web_Competition.pdf
- Team: Backend (repo owner, working with Claude), Frontend, Tester. Time: 2 hours.
- Stack: React+Vite+Tailwind / Node+Express / PostgreSQL on Supabase (pg) / JWT / Jest+Supertest. Hosting: Vercel.
- Push directly to `main`. No AI co-author lines in commits.

## Backend run
```
cd backend && npm install   # put DATABASE_URL (Supabase pooler, port 6543) + JWT_SECRET in backend/.env
npm run seed && npm run dev   # http://localhost:5000/api/health
```
Files: src/schema.sql, src/db.js (pg pool: q/one/tx, snake_case->camelCase), src/seed.js, src/middleware.js (auth, requireRole, limiter, pager, grade, toCsv), src/routes/*.js, src/app.js

## Status
| Who | Done |
|---|---|
| Claude | TASKS.md, API.md, FRONTEND.md, QA.md, skeleton |
| Backend | Switched SQLite -> Supabase Postgres (not yet run against a real DB). B1 schema, B2 seed, B3 auth (login/me, rate limit), B4 fees (my-challan, idempotent pay, verify, admin list/reject) — smoke tested |
| Frontend (Omamah) | Completed F1–F9 in `frontend/` (white/green/blue theme, all student/public/admin pages, native confirm dialogs, print stylesheet, CSV export, offline demo preview mode, Vercel SPA rewrite) |

## Next up (backend)
- B5 registration (atomic seat update + waitlist + drop promotion + slot check) → routes/registrations.js, GET /courses with 5s cache
- B6 exams + datesheet, B7 results/CGPA, B8 admin, B9 loadtest script

## DEPLOY EARLY (team decision)
- Deploy as soon as a first working version exists, then redeploy after each feature — do not leave it for the end.
- Plan: 2 Vercel projects from this repo. Backend: root `backend` (api/index.js + vercel.json), env DATABASE_URL, JWT_SECRET. Frontend: root `frontend`, env VITE_API_URL=<backend-url>/api. DB: Supabase (run `npm run seed` locally once against it).
- Status: NOT deployed yet. Put live URLs here once deployed.

## Notes
- Seed: FA23-BCS-008 has a future slot (demo of staggered slots). CS-498 = 3 seats, CS-499 = 5 seats. Students 001–008 pre-registered in CS-301/302/303 (10 cr).
- Date sheet clash in seed: CS-305 & CS-306 both in room A-103 on same day overlapping.

## Known bugs / blockers
- none yet
