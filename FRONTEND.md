# FRONTEND GUIDE (Member 2)

Read first: [PROBLEM.md](PROBLEM.md) (official spec), [API.md](API.md) (all endpoints + response shapes) and your tasks F1–F9 in [TASKS.md](TASKS.md).
Work ONLY inside `frontend/`. `git pull` often — backend pushes routes as they finish.

## 1. Setup (run once)
```bash
cd frontend
npm create vite@latest . -- --template react     # choose "Ignore files and continue" if asked
npm install
npm install react-router-dom axios react-hot-toast
npm install -D tailwindcss @tailwindcss/vite
```
`vite.config.js`: `import tailwindcss from '@tailwindcss/vite'` and add `tailwindcss()` to plugins.
`src/index.css`: replace content with `@import "tailwindcss";`
Run: `npm run dev` → http://localhost:5173

## 2. Folder structure
```
src/
  api.js              axios instance (below)
  context/AuthContext.jsx   { user, token, login(), logout() } — token in localStorage
  components/         Layout.jsx (navbar + sidebar, mobile menu), ProtectedRoute.jsx, Spinner.jsx, ErrorBox.jsx
  pages/public/       Login.jsx, VerifyChallan.jsx, AccessDenied.jsx
  pages/student/      Dashboard, Fee, Registration, MyCourses, DateSheet, TakeExam, Results
  pages/admin/        AdminDashboard, Courses, Challans, WindowReports, Exams, PublishResults
```

## 3. api.js
```js
import axios from 'axios';
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api' }); // set VITE_API_URL on deploy
api.interceptors.request.use(c => { const t = localStorage.getItem('token'); if (t) c.headers.Authorization = `Bearer ${t}`; return c; });
api.interceptors.response.use(r => r, e => {
  if (e.response?.status === 401) { localStorage.clear(); location.href = '/login'; }
  e.message = e.response?.data?.error || 'Server not reachable, please retry';
  return Promise.reject(e);
});
export default api;
```
Every error from backend is `{ error: "message" }` → show it with `toast.error(e.message)`.

## 4. Routes
| Path | Page | Access |
|---|---|---|
| /login, /verify | Login, VerifyChallan | public |
| /student, /student/fee, /student/register, /student/courses, /student/datesheet, /student/exam/:id, /student/results | student pages | role student |
| /admin, /admin/courses, /admin/challans, /admin/window, /admin/exams, /admin/results | admin pages | role admin |
| /denied | AccessDenied | any |

`ProtectedRoute role="admin"`: no token → `/login`; wrong role → `/denied`. After login redirect by `user.role`.

## 5. Rules that judges check
- Every page: loading spinner, empty state, friendly error (never blank page).
- Disable buttons while request is running (Pay, Register) — prevents double click.
- Take Exam: timer = `deadline - now` from server response (not local start). Save each answer with `PATCH /exams/:id/answers`. On refresh call `/start` again — it returns the same attempt + saved answers. Auto-submit at 0.
- Date sheet: `window.print()` button; show "Revised" badge; red banner if `feeBlocked`.
- Results: show grading scale table (from API `scale`).
- Mobile: test at 375px width.

## 6. Deploy (Vercel)
Create `frontend/vercel.json` so page refresh on /student/... works with react-router:
```json
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```
Vercel project: Root Directory `frontend`, Framework Vite, env `VITE_API_URL=<backend-url>/api` (see PROGRESS.md for the live backend URL).

## 6b. Until backend is ready
Backend URL may not work for the first ~30 min. Build pages with dummy data matching API.md shapes, then swap to `api.get(...)`.

## 7. Demo accounts (official dataset, loaded by `npm run seed`)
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

Verify Challan results: GENUINE_PAID, INVALID_CODE, UNPAID, REJECTED, NOT_FOUND. Grading scale: backend/data/grading_scale.json (A=4.0, A-=3.67, B+=3.33, B=3.0, B-=2.67, C+=2.33, C=2.0, D=1.0, F=0).

## 8. Prompt for your AI assistant
> I am the frontend dev in a hackathon. Read PROBLEM.md, FRONTEND.md, API.md and TASKS.md in this repo. Build the React app in `frontend/` following them exactly. Do tasks F1→F9 in order, commit and push to main after each task, and tick the box in TASKS.md.
