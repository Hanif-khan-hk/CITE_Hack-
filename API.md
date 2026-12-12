# API Contract

Base URL `http://localhost:5050/api`. Auth header `Authorization: Bearer <token>`.
Errors always return `{ "error": "Readable message" }` with a proper status (400/401/403/404/409/429).
List endpoints accept `?page=1&limit=20` and return `{ items: [], total, page }`.

## Auth
| Method | Route | Body / Query | Response |
|---|---|---|---|
| POST | /auth/login | `{ identifier, password }` (roll no or email) | `{ token, user:{id,name,rollNumber,role,semester} }` |
| GET | /auth/me | – | `{ user }` |
| GET | /auth/portal-accounts | – | `{ enabled, students[] }` demo personas |
| POST | /auth/portal | `{ role, userId? }` | `{ token, user }` one-click demo sign-in (disable with PORTAL_LOGIN=0) |

## Fees
| GET | /fees/my-challan | – | `{ id, challanNumber, amount, dueDate, status, paidAt, verificationCode }` |
|---|---|---|---|
| POST | /fees/pay/:challanId | – | challan (paying twice returns same challan, no duplicate) |
| GET | /fees/verify/:challanNumber | `?code=` | `{ result: "GENUINE_PAID" \| "INVALID_CODE" \| "UNPAID" \| "REJECTED" \| "NOT_FOUND", message }` (public, dataset codes) |
| GET | /admin/challans | `?status=&page=` | list |
| PATCH | /admin/challans/:id/reject | – | challan |

## Courses & Registration
| GET | /courses | `?page=&search=` | list of `{ id, code, title, creditHours, totalSeats, remainingSeats }` |
|---|---|---|---|
| POST | /registrations | `{ courseId, waitlist? }` | `{ status, registration, message }`; full course → 409 `COURSE_FULL` unless `waitlist:true` |
| GET | /courses/live | – | Server-Sent Events stream of seat counts |
| DELETE | /registrations/:id | – | `{ ok:true, promoted: studentId\|null }` |
| GET | /registrations/my | – | `{ items:[{id, course, status, waitlistPosition}], totalCredits, slot }` |

Error messages for register: `Fee unpaid`, `Course full`, `Registration window closed`, `Credit limit exceeded (18)`, `Already registered`, `Your slot starts at <time>`.

## Exams
| GET | /exams/datesheet/my | – | `{ published, feeBlocked, items:[{examId, course, type, date, startTime, durationMinutes, room, revised}] }` |
|---|---|---|---|
| GET | /exams/available | – | exams student can take now |
| POST | /exams/:id/start | – | `{ attemptId, startedAt, deadline, questions:[{id,text,options[]}], answers }` (NO correct answers) |
| PATCH | /exams/:id/answers | `{ answers:[{questionId, option}] }` | `{ ok:true }` (autosave) |
| POST | /exams/:id/submit | `{ answers }` | `{ score, totalMarks, status }` — 403 if after deadline |
| GET | /exams/notifications | – | `{ items }` inbox |

## Results
| GET | /results/my | – | `{ semesters:[{semester, gpa, results:[{course, marks, totalMarks, percentage, grade}]}], cgpa, scale }` |
|---|---|---|---|
| GET | /results/cgpa | – | `{ semesterGpa, cgpa }` |

Grading scale: A ≥85 = 4.0, B+ ≥80 = 3.5, B ≥70 = 3.0, C+ ≥65 = 2.5, C ≥60 = 2.0, D ≥50 = 1.0, F < 50 = 0.

## Admin (role = admin)
| GET | /admin/stats | – | `{ totalStudents, challansPaid, challansUnpaid, registrationsToday, nearlyFullCourses:[] }` |
|---|---|---|---|
| GET/POST | /admin/courses | course fields | list / created |
| PATCH | /admin/courses/:id | fields | updated |
| GET | /admin/window | – | `{ isOpen, startTime, endTime }` |
| PATCH | /admin/window | `{ isOpen }` | window |
| GET | /admin/registrations | `?courseId=&format=csv` | list or CSV |
| GET | /admin/students | `?search=&page=` | list |
| GET/POST | /admin/exams | `{ courseId, title, type, date, startTime, durationMinutes, room, totalMarks, questions?, opensAt?, closesAt? }` | list / created (409 on clash) |
| PATCH | /admin/exams/:id | fields | updated (marks revised if published) |
| PATCH | /admin/datesheet/publish | – | `{ ok }` or 409 with clashes |
| PATCH | /admin/results/publish | `{ examId }` | `{ ok }` |
| GET | /admin/results/:examId | `?format=csv` | `{ average, highest, lowest, items }` or CSV |
| PATCH | /admin/results/:id | `{ marks }` | updated (GPA recalculated) |

## Extras
| GET | /admin/ledger | – | `{ items, integrity:{ ok, entries, brokenAt? } }` hash-chained audit log |
|---|---|---|---|
| POST | /admin/loadtest/run | `{ requests, seats }` | runs 50 concurrent registrations server-side, returns `{ succeeded, correct, outcomes }` |
| POST | /admin/loadtest/prepare | `{ requests, seats }` | creates bots + fresh course, returns tokens (used by `npm run loadtest`) |
| POST | /admin/results | `{ examId, rollNumber, marks }` | enter a written-exam mark |
