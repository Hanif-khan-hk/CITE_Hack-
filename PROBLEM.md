# PROBLEM STATEMENT â€” CITE 2026 "University Chaos"

> Auto-extracted text of [docs/CITE_2026_Web_Competition.pdf](docs/CITE_2026_Web_Competition.pdf). Tables may look misaligned â€” check the PDF if unclear.
> Key sections: 4 seed data Â· 5 data model Â· 6 modules M1â€“M6 Â· 7 load handling Â· 8 API routes Â· 9 pages Â· 10 judge edge cases Â· 12 rubric Â· 13 submission.

```text
                   CITE 2026: Web Development Competition

          COMSATS University Islamabad, Abbottabad Campus | Department of Computer Science

Challenge: "University Chaos" -- Build a Smart Registration & Fee Portal

Duration           Assessment  Technology choice                          AI assistance

3 hours (180 min)  100 marks   Participants' choice                       Permitted

1. Competition scenario

A university with 8,000 students still handles fee submission, course registration and result checking through paper
forms and long queues. On every registration day, the old server crashes within the first hour because thousands of
students log in at once. Worse, fake fee challans have appeared, and some students have been registered for courses
without paying. Seats in popular courses are also given out unfairly: whoever has the fastest internet wins.

The administration has hired your team to build a working web portal that makes registration fair, fast and fraud-
resistant.

         Your task: Build a full-stack web application using a technology stack of your choice that lets students
         pay fees, register for courses and check results, and lets administrators manage everything. The portal
         must keep working when many students use it at the same time.

Focus: this is a pure web development challenge. Judges care about a working product, clean architecture, sensible data
design and a usable interface.

2. Learning objectives

    · Design a real-world data model and REST API using an appropriate backend technology and database.
    · Build role-based frontend interfaces (student and admin) that communicate with the API.
    · Handle limited resources (course seats) correctly when many users act at once.
    · Prevent fraud with verifiable fee records instead of paper documents.
    · Think about fairness, edge cases and user experience, not only features.

3. Required environment and rules

    · Technology stack: Participants may choose suitable frontend, backend and database technologies.
    · Runtime and ports: Participants may use appropriate local development servers and ports for their chosen

         technologies.
    · Use only synthetic data: fictional students, courses and fee amounts. No real CNICs, phone numbers or payment

         details.
· Teams of up to 3 members are allowed (organizers may adjust). Work may be divided between frontend and
    backend.

· AI tools and supporting libraries/packages may be used. Participants are responsible for the submitted solution
    and should be able to explain their key implementation choices and demonstrate how the application works.
    Judges will assess all teams using the same published rubric, focusing on functionality, correctness, security,
    reliability, usability, code quality and demonstrated understanding--not on whether a particular AI tool or
    supporting library was used. Judges may ask questions during a short live demo.

· No paid third-party services are required. A real payment gateway must not be integrated; use a simulated
    payment flow.

· Organizers should provide a seed dataset or allow participants to generate their own.

4. Required roles and accounts

Provide a repeatable seed script (the provided seed/setup command) that creates:

Role                Minimum accounts                     Purpose

Student             10 (include at least 2 with unpaid Pay fees, register courses, view results
                    fees, 1 with a fee defaulter flag)

Admin               1                                    Manage courses, fees, results, verify challans
                                                         Create exams and enter marks for own courses
Teacher (optional)  1

The seed script must also create at least 8 courses, of which at least 2 have very few seats (for example 3 to 5) so that
seat limits can be demonstrated.

It must also seed a date sheet of at least 6 scheduled exams (with rooms and times, including one deliberate clash for
demonstration) and 1 ready-made MCQ exam with at least 10 questions that opens for a short window, so judges can
test the exam flow.

5. Minimum data model (database entities / tables / collections)

You may add fields, but these collections are required.

Collection             Key fields

users                  name, rollNumber, email, passwordHash, role, semester, department

courses                code, title, creditHours, semester, department, totalSeats, enrolledCount

registrations          student, course, status (registered / waitlisted / dropped), createdAt

challans               challanNumber (unique), student, amount, status (generated / paid /
                       rejected), paidAt, verificationCode
Collection           Key fields
results
registrationWindows  exam, student, marks, grade, semester, publishedAt (generated from graded
exams                attempts)

examAttempts         semester, startTime, endTime, isOpen

                     course, title, type (midterm / final), date, startTime, durationMinutes, room,
                     totalMarks, questions[ ], opensAt, closesAt, isDateSheetPublished,
                     isResultPublished

                     exam, student, answers[ ], startedAt, submittedAt, score, status (in progress /
                     submitted / auto-submitted)

6. Mandatory functional modules

M1. Authentication and roles (10 marks)

    · Login with roll number (or email) and password; passwords must be securely hashed.
    · Secure token-based or session-based authentication. Protected API routes and protected frontend pages.
    · Students see only student pages; admins see only admin pages. A student who types an admin URL must be

         redirected or shown an access-denied page.
    · Logout clears the session.

M2. Fee module and fraud prevention (20 marks)

    · Student dashboard shows their current semester fee challan (amount, due date, status).
    · A simulated payment flow: the student clicks Pay, the system marks the challan as paid and generates a unique

         verification code.
    · Every challan has a unique challan number. A challan number cannot be reused, edited by a student or paid

         twice.
    · A Verify Challan page (public or admin) where anyone can enter a challan number plus verification code and see

         whether it is genuine, paid, unpaid or invalid. This is how a fake challan is caught.
    · Admin can view all challans, filter by status, and mark a challan as rejected.
    · Clicking Pay twice quickly, or refreshing during payment, must not create a duplicate payment or a duplicate

         record.

M3. Course registration with fair seat handling (25 marks)

This is the heart of the challenge.

    · Students see the list of courses available for their semester with remaining seats.
    · A student can register only if:

              o the registration window is open,
              o their fee challan is paid,
              o the course has a free seat,
              o they are not already registered in that course,
              o they stay within the maximum credit hours (for example 18).
    · No overbooking. If a course has 3 seats and 50 students click Register at the same moment, exactly 3 succeed.
         (Hint: think about atomic database updates, not read-then-write.)
    · When a course is full, the student can join a waitlist. If a registered student drops the course, the first waitlisted
         student gets the seat automatically.

    · A student can drop a course while the window is open and see an updated registered-courses list with total
         credit hours.

    · Clear messages for every failure case (fee unpaid, course full, window closed, credit limit exceeded).

M4. Exam module and date sheet (10 marks)

This module covers the date sheet and the online exams. Marks from graded exams are stored per attempt and become
the input for the separate Results module (M5).

Date sheet mechanism

    · Admin creates exam entries: course, exam type (midterm or final), date, start time, duration and room or hall.
    · Clash detection: the system rejects an entry when two exams use the same room at overlapping times, or when

         it would give a group of students two exams at the same time.
    · Each student gets a personalized date sheet built automatically from their registered courses only, sorted by

         date, with a printable view.
    · The date sheet stays hidden until the admin clicks Publish. After publishing, any change marks the entry Revised

         and notifies the affected students inside the app.
    · A student with an unpaid challan sees their date sheet marked Exam entry blocked: fee unpaid.

Online exam

    · Admin (or teacher) creates an exam for a course with at least 10 multiple-choice questions, marks per question,
         duration and an open-to-close time window.

    · A student sees Take Exam only for courses they are registered in, only during the window, only if their fee is
         paid, and only once.

    · A visible countdown timer runs. Answers are saved as the student goes, and the start time is kept on the server,
         so refreshing the page neither loses answers nor resets the timer.

    · The exam auto-submits when time ends. The server rejects any submission that arrives after the deadline.
    · MCQs are auto-graded. Correct answers are never sent to the browser before submission.

M5. Results module and CGPA (5 marks)

This module is separate from the exam module. It reads the graded marks that exams produce and turns them into
results, GPA and CGPA.

    · The student's My Results page lists every published exam: course, marks obtained, total marks, percentage and
         grade.

    · Results stay hidden until the admin clicks Publish results for an exam.
    · The system calculates the semester GPA and the total CGPA automatically from all published exam results,

         weighted by course credit hours. The grading scale used (for example, A = 4.0, B = 3.0) must be shown on the
         page and written in the README.
    · Results are shown semester by semester with a running CGPA.
    · If the admin corrects a mark, GPA and CGPA update automatically.
    · A student can only see their own results.
    · Admin can view results per course (average, highest, lowest) and export them as CSV.

M6. Admin dashboard (5 marks)

    · Summary cards: total students, challans paid vs unpaid, registrations today, courses nearly full.
    · Manage courses: add, edit, change seat counts.
     · Open and close the registration window.
     · View the registrations list per course and export it as CSV.
     · Search students by name or roll number.

7. Handling "registration day" load (10 marks)

The old system crashed because everyone logged in at once. Your solution does not need to serve 8,000 real users, but it
must show design thinking and a visible demonstration.

Implement at least three of the following and be ready to explain them:

    · Staggered registration slots: students are allocated time slots by roll number range or CGPA, so not everyone
         enters at the same moment. Show the student their assigned slot and block early access.

    · Pagination and filtering on all large lists (courses, students, challans).
    · Database indexes on frequently searched fields (roll number, challan number, course code).
    · Caching of the course list for a few seconds.
    · Request rate limiting on login and registration endpoints.
    · Lightweight API responses: send only the fields the page needs.
    · Loading states, retry messages and optimistic UI so students are never left staring at a blank screen.

Load demonstration (required): include a small script (the provided load-test command) or a documented procedure
that fires about 50 simultaneous registration requests at a 5-seat course and prints how many succeeded. The answer
must be exactly 5.

8. Required API routes (minimum)

Names can differ, but equivalent functionality must exist.

Method  Route                                               Purpose
                                                            Log in, return JWT
POST    /api/auth/login                                     Current user
                                                            Student's current challan
GET     /api/auth/me                                        Simulated payment
                                                            Verify a challan (with code)
GET     /api/fees/my-challan

POST    /api/fees/pay/:challanId

GET     /api/fees/verify/:challanNumber

GET     /api/courses                                        Courses for the student's semester
POST    /api/registrations                                  Register for a course
DELETE  /api/registrations/:id                              Drop a course
GET     /api/registrations/my                               Student's registered and waitlisted courses
GET     /api/results/my                                     Student's published results
POST    /api/admin/exams                                    Admin creates an exam or date sheet entry
Method  Route                         Purpose
PATCH   /api/admin/window             Open or close registration
GET     /api/admin/stats              Dashboard numbers
GET     /api/exams/datesheet/my       Student's personalized date sheet
POST    /api/exams/:id/start          Start an exam attempt (server records start time)
POST    /api/exams/:id/submit         Submit answers (rejected after the deadline)
PATCH   /api/admin/datesheet/publish  Publish the date sheet (clash check runs first)
PATCH   /api/admin/results/publish    Publish results for an exam
GET     /api/results/cgpa             Student's semester GPA and total CGPA

9. Required frontend pages (minimum)

Public: Login, Verify Challan.

Student: Dashboard, Fee and Challan, Course Registration, My Courses, My Date Sheet, Take Exam, My Results.

Admin: Admin Dashboard, Manage Courses, Challan Management, Registration Window and Reports, Manage Exams
and Date Sheet, Publish Results.

The interface must be responsive (usable on a phone), show clear success and error messages, and have a consistent
layout with navigation. Prioritize usability over fancy styling.

10. Edge cases the judges will test

Expect the judges to try these during the demo. Plan for them early.

    1. Student with an unpaid challan tries to register for a course.
    2. Two students try to take the last seat at the same time.
    3. A student clicks Register twice on the same course.
    4. A student drops a course and a waitlisted student gets the seat.
    5. A student tries to open an admin page by typing the URL.
    6. A student tries to view another student's results or challan.
    7. Someone enters a challan number that does not exist or a wrong verification code.
    8. Registration window is closed, but a student calls the API directly.
    9. A student goes above the credit hour limit.
    10. The server returns an error and the user still sees a friendly message, not a blank page.

Exam and date sheet cases: two exams in the same room at the same time; a student given two exams at the same
hour; a student refreshing the page in the middle of an exam; a submission that arrives after time is up; a student
opening an exam for a course they did not register; a student with an unpaid challan trying to start an exam; and a
request for the answer key before submission.
11. Recommended 180-minute schedule

Elapsed time  Activity                        Output
                                              Repos created, database connected, project structure
00­15 min     Setup, planning, split roles

15­50 min     Backend foundation              Models, seed script, auth, role middleware
50­95 min     Core backend features
                                              Fee, verify challan, registration with seat logic, exams and
95­140 min    Frontend development            date sheet

                                              Login, student pages, admin pages connected to the API

140­160 min   Load handling                   Slots, pagination, indexes, load test script
160­180 min   Testing, polish and submission  Edge case checks, README, ZIP file

12. Marking rubric (100 marks)        Scoring breakdown                                               Marks

Assessment area                       Hashed passwords (3), JWT login (3), role-protected API and 10
Authentication and roles              pages (4)
Fee module and fraud prevention
                                      Challan view and simulated payment (6), unique challan and 20
Course registration                   no duplicate payment (6), verify challan page (5), admin
                                      challan management (3)
Exam module and date sheet
                                      Eligibility rules (7), no overbooking under simultaneous        25
Results module and CGPA
Admin dashboard                       requests (8), waitlist and auto-promotion (5), drop course and
Registration-day load handling
UI and user experience                credit limit (5)
Code quality, README and explanation
                                      Date sheet with clash detection and personalized view (4),      10

                                      exam timer, auto-submit and auto-grading (4), eligibility

                                      checks for fee and registration (2)

                                      Results from published exams (2), semester GPA and total        5

                                      CGPA calculation (2), own results only (1)

                                      Stats (2), manage courses and window (2), CSV export (1)        5

                                      At least three techniques (6), working load test showing        10

                                      correct result (4)

                                      Responsive layout, clear messages, loading and error states 10

                                      Clean structure (2), runnable package and README (2), clear 5
                                      explanation of own work (1)
Assessment area  Scoring breakdown                                                               Marks
                                                                                                 100
TOTAL            Partial credit is awarded for independently working
                 components.

Tie-break: higher registration score, then fee module score, then UI score.

13. Submission checklist

Submit one ZIP named TeamID_UniversityChaos.zip containing:

    · backend/ (API, data models, seed/setup script, load test script)
    · frontend/ (web application)
    · screenshots/ (at least 8 screenshots covering student, admin and verify-challan pages)
    · .env.example (never include real secrets or passwords)
    · README.md with:

              o setup steps and exact run commands (install, seed, start server, start client)
              o dummy accounts (roll number, password, role)
              o how to run the load test and its expected output
              o which load-handling techniques you used
              o known limitations and what you would improve with more time

Do not include generated dependency folders in the ZIP. Judges must be able to install dependencies, initialize the
database and run the application using the setup instructions in the README.

Judges may request a short live demonstration after the deadline.

14. Optional extensions (only if time remains)

Optional work does not replace mandatory tasks or increase the 100-mark total, but may be used by judges to break
ties.

    · QR code on the challan that opens the Verify Challan page automatically.
    · PDF download of the paid challan and the registration slip.
    · Email-style notification log (shown inside the app) when a waitlisted student gets a seat.
    · Real-time seat counter using Socket.IO so students watch seats change live.
    · Dark mode and basic accessibility improvements.

15. Tips for participants

    · Build the seed script first. Everything else depends on good test data.
    · Get one full flow working end to end (login, pay, register) before adding extra features.
    · Seat handling is where most teams lose marks. Plan it before writing the register route.
    · Keep the UI simple and clear. A working plain interface beats a broken beautiful one.
    · Commit your work regularly and write the README while building, not at the last minute.

```
