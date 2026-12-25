# Joineazy Assignment Desk

A course-aware assignment acknowledgement desk for students, groups and professors, built with React, Tailwind CSS, Express, PostgreSQL and JWT authentication. This is the Round 2 upgrade of the Joineazy Assignment Desk prototype: the flat “assignment → group” model from Round 1 has been replaced with courses, course-scoped groups, individual/group submission types and leader-only group acknowledgements.

**Live app:** https://joineazy-assessment.vercel.app

**API:** https://joineazy-api-six.vercel.app/api/v1

**Demo video (Round 2 walkthrough):** [docs/demo/joineazy-round2-demo.mp4](docs/demo/joineazy-round2-demo.mp4)

**Repository:** https://github.com/RishavK1/joineazy-assessment

![Student courses in Joineazy Assignment Desk](frontend/public/screenshot-student-overview.png)

> **What this app does and does not do.** Files are uploaded to OneDrive by students; JASS stores the OneDrive folder link on each assignment and records acknowledgements. It does not accept file uploads and cannot verify that a file exists in OneDrive.

---

## What changed in Round 2

| Area | Round 1 | Round 2 |
| --- | --- | --- |
| Roles | `student`, `admin` | `student`, `professor` (migration converts legacy admins) |
| Work structure | Flat assignments targeted at everyone or selected groups | Courses taught by professors; every assignment belongs to one course; students are enrolled in courses |
| Groups | One global group per student | One group per course per student, with leader transfer, leave, rename, add/remove member |
| Submission types | Implicitly per-student | `individual` or `group` on every assignment |
| Group acknowledgement | Each member confirmed separately | Only the group leader acknowledges; one group-level record reflects as acknowledged for every current member |
| Student experience | One flat list | Dashboard with clickable enrolled-course cards → course page → assignment page, with progress bars, checkmarks and acknowledgment status |
| Professor experience | `/admin/*` analytics, no course context | `/professor/*` overview, course pages, assignment CRUD, submission monitoring by group/student with status filters, groups and students directories |
| Forms & states | Basic | Zod-validated forms, field-level server error mapping, unsaved-changes blocker, skeleton loaders, empty/error states, confirm dialogs with consequence copy, toasts and subtle motion |

Round 1 data was demo-only, so migration `0002_course_workflow.sql` rebuilds the assignment/groups tables and the seed command repopulates the Round 2 dataset. A fresh database runs `0001_init.sql` then `0002_course_workflow.sql`.

---

## Demo accounts

Run the seed script (or use the live deployment) and sign in with any of these accounts. All seeded students use the password `DemoStudent!2026`.

| Role | Email | Password | What to try |
| --- | --- | --- | --- |
| Professor (CS301, CS302) | `professor@college.test` | `DemoProf!2026` | Overview, course pages, assignment CRUD, by-group/by-student monitoring, filters, groups and students directories |
| Professor (CS303) | `arjun.verma@college.test` | `DemoProf!2026` | Shows professor scoping: only CS303 Operating Systems and its students/groups |
| Student — group leader | `aarav.nair@college.test` | `DemoStudent!2026` | Leader of **Atlas** (CS301) and **Atlas Web** (CS302); one individual assignment still pending in CS301 |
| Student — member only | `bhavna.rao@college.test` | `DemoStudent!2026` | Member of Atlas and Atlas Web; group acknowledgements show for her, but she cannot acknowledge for the group |
| Student — leader of Pixel | `diya.singh@college.test` | `DemoStudent!2026` | Leader of **Pixel** (CS302); can acknowledge the pending group assignment **Team landing page sprint** — it then shows as acknowledged for Eshan and Farah too |
| Student — member of Pixel | `farah.khan@college.test` | `DemoStudent!2026` | Sees the pending Pixel group assignment with the leader-only explanation until Diya acknowledges |
| Student — no group in CS301 | `kabir.malhotra@college.test` | `DemoStudent!2026` | CS301 group assignments prompt him to join or create a group; he is a member of **Kernel** in CS303 |

The remaining seeded students are `chirag.patel`, `eshan.gupta`, `gaurav.mehta`, `harini.iyer`, `imran.sheikh`, `juhi.deshmukh` and `lavanya.reddy` at `@college.test`, all with password `DemoStudent!2026`.

### Seeded dataset

`npm run db:seed` (and the production seed) creates:

- 2 professors, 12 students and 3 courses — **CS301 Database Systems** (12 students, 2 groups, 3 assignments), **CS302 Web Engineering** (8 students, 2 groups, 2 assignments), **CS303 Operating Systems** (6 students, 1 group, 2 assignments)
- 26 course enrollments, 5 course-scoped groups (**Atlas**, **Bravo**, **Atlas Web**, **Pixel**, **Kernel**) and 16 group memberships
- 7 assignments: 4 individual and 3 group
- 23 acknowledgement records: 19 individual submissions and 4 group acknowledgements by leaders; due dates are relative to seed time so there is always a mix of closed, due-soon and upcoming work

Every seeded assignment uses the real OneDrive folder link supplied in Round 1. The seed summary reports `{ professorCount: 2, studentCount: 12, courseCount: 3, groupCount: 5, assignmentCount: 7, acknowledgementCount: 23 }`.

---

## UI/UX rationale

The interface is designed as a calm **academic register**: Newsreader (display serif) for titles and Instrument Sans for interface text, an ink-blue palette on a cool paper canvas, thin rules and tabular numerals for counts and dates. It replaces the Round 1 table-heavy admin screen with role-specific paths that answer one question per screen.

- **Role-first navigation.** Students only need two destinations: **Courses** and **My groups**. Professors get **Overview**, **Assignments**, **Groups** and **Students**. The masthead is a flat row of links (no hidden menu) and becomes a second row of large touch targets on small screens.
- **Courses are the student's front door.** The student dashboard opens with term totals, the nearest deadline and clickable enrolled-course cards. Each card shows the professor, a progress bar, acknowledged/total counts, completion percentage, group role and overdue risk, so a student knows where to look before opening anything.
- **Progress is legible at a glance.** Assignment and course progress use labelled progress bars, roll strips, tinted status badges and checkmarks for each member. The assignment page shows the submission type, deadline, professor, description, OneDrive link, an acknowledgment stamp and the group roll with the leader marked.
- **Feedback is immediate and honest.** Skeletons mirror the final layout while data loads. Inline validation appears on blur/submit and server field errors map back onto the same fields. Empty states explain the next action, error states are retryable, and 401/403/404 responses produce friendly screens rather than raw errors.
- **Sensitive actions confirm and explain.** Acknowledging opens a dialog naming the assignment (and group) and stating that it cannot be undone. Deleting an assignment names how many recorded acknowledgements will be removed; deleting a group explains the effect on group acknowledgements; leaving a group explains leadership handover. The edit form blocks navigation with unsaved changes.
- **Leader-only is taught, not just denied.** A non-leader member opening a pending group assignment sees who the leader is, why they cannot acknowledge, and that their status will update automatically — the same rule the API enforces with `403 LEADER_ONLY`.
- **Subtle motion with meaning.** Status badges pop, checkmarks draw in, stamps scale in and progress bars ease when an acknowledgement lands. Motion is short (120–320 ms), only used for status changes, and disabled under `prefers-reduced-motion`.
- **Accessible by default.** Semantic landmarks, a skip link, one `h1` per page, labelled inputs with `aria-invalid` and described error text, visible focus rings, 44 px touch targets, keyboard-operable Radix tabs/dialogs with focus return, and status messages announced through `role="status"` toasts.
- **Responsive throughout.** Cards stack in a single column on phones, professor registers reflow into labelled summaries, filters wrap, and the student dashboard remains usable at 390 px (see the mobile screenshot below).

### Walkthrough

**Student**

1. **Create account / sign in.** Registration validates full name, college email, student ID and password confirmation. Login shows field and form errors, a loading state and then redirects by role (`/app` for students, `/professor` for professors). An explicit `?next=` path is honoured only when it belongs to the signed-in role, so switching accounts in one browser never lands on a forbidden page.
2. **Courses dashboard.** Term summary, nearest deadline and enrolled course cards. Each card opens `/app/courses/:id`.
3. **Course page.** Course header, professor, completion summary, group badge and every assignment in the course with its type, due state and the student's status. Filter tabs (all / pending / submitted / overdue) live in the URL so the view survives refresh and back navigation.
4. **Assignment page.** Title, course, professor, deadline, description, OneDrive link, submission type, and a right-hand panel with the student's own status or the group roll. For an individual assignment the student clicks **Yes, I have submitted** and confirms in a dialog. For a group assignment the group leader clicks **Acknowledge for the group**; the dialog names the group and warning that it applies to every member. Members who are not the leader see the **Only the group leader can acknowledge** panel.
5. **My groups.** Course-scoped group cards let a student create a group for a course they are enrolled in, rename or delete it (leader), add a member by email or student ID, remove a member, or leave (with automatic leadership handover to the next member).

**Professor**

1. **Overview.** Register counts (courses, students, groups, active work), overall completion, **Courses you teach** cards, completion by assignment, work due in the next 48 hours, groups needing attention and recent acknowledgements.
2. **Course page.** Summary counts and the course's assignments and groups, with a **New assignment** shortcut that preselects the course.
3. **Assignments.** Search by title/course, filter by course and state (All / Active / Closed), clear filters, and jump to view or edit. Creating and editing use a validated form; once an assignment has acknowledgements its course and submission type are locked in the UI and enforced by the API.
4. **Assignment detail.** Summary tiles (Eligible, Acknowledged, Pending, Late, Overdue, Completion), overdue notice, OneDrive link and two views: **By group** (leader, member roll, who acknowledged and when) and **By student** (searchable, filterable by submission status such as Confirmed, Pending, Overdue, Late). Delete asks for confirmation and reports how many acknowledgements will be removed.
5. **Groups and Students.** Groups can be filtered by course and expanded to show each member with a leader badge and the group's confirmation totals. Students can be searched, filtered by course and progress status, paginated, and opened for a per-student summary, groups and assignments.

---

## Screenshots and recordings

The acknowledgement flow — group leader Diya acknowledges **Team landing page sprint** for Pixel, and the status updates for the whole group:

![Group leader acknowledges a group assignment](docs/screenshots/acknowledge-group.gif)

### Student views

| Courses dashboard | Course page |
| --- | --- |
| ![Student courses dashboard](docs/screenshots/student-courses.png) | ![Student course page](docs/screenshots/student-course.png) |

| Group assignment — acknowledged for all members | Group assignment — member (leader-only) |
| --- | --- |
| ![Group assignment acknowledged by the leader](docs/screenshots/student-assignment-group.png) | ![Group assignment seen by a non-leader member](docs/screenshots/student-assignment-member.png) |

| My groups | Mobile courses dashboard (390 px) |
| --- | --- |
| ![Course-scoped student groups](docs/screenshots/student-group.png) | ![Student courses on mobile](docs/screenshots/student-courses-mobile.png) |

### Professor views

| Overview | Assignment by group |
| --- | --- |
| ![Professor overview](docs/screenshots/professor-overview.png) | ![Professor assignment detail by group](docs/screenshots/professor-assignment-group.png) |

| Assignment by student with filters | Groups with members expanded |
| --- | --- |
| ![Professor assignment detail by student](docs/screenshots/professor-assignment-students.png) | ![Professor groups directory](docs/screenshots/professor-groups.png) |

| Students directory | Student detail |
| --- | --- |
| ![Professor students directory](docs/screenshots/professor-students.png) | ![Professor student detail](docs/screenshots/professor-student-detail.png) |

More screens: [course page](docs/screenshots/professor-course.png) and [edit assignment with locked course/type](docs/screenshots/professor-assignment-edit.png).

The full walkthrough video is at [`docs/demo/joineazy-round2-demo.mp4`](docs/demo/joineazy-round2-demo.mp4).

---

## Setup and run instructions

### Local development

Requires Node.js 22.12 or later, npm and a running PostgreSQL instance.

Create development and disposable test databases:

```bash
createdb jass_dev
createdb jass_test
```

From `backend/`:

```bash
cp .env.example .env
npm ci --ignore-scripts
```

Edit `backend/.env`:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Your PostgreSQL connection string for `jass_dev` |
| `JWT_SECRET` | A random secret of at least 32 characters |
| `CORS_ORIGINS` | `http://localhost:5173` |
| `DATABASE_SSL` | `false` locally; `true` for hosted databases requiring TLS |

Then run:

```bash
npm run db:migrate
npm run db:seed
npm run dev
```

The API runs at `http://localhost:4000/api/v1`.

In a separate terminal, from `frontend/`:

```bash
cp .env.example .env
npm ci --ignore-scripts
npm run dev
```

Open `http://localhost:5173`. The default frontend setting is `VITE_API_URL=http://localhost:4000/api/v1`. Other backend settings and seed overrides are documented in [`backend/.env.example`](backend/.env.example).

**Data safety:** `db:seed` replaces application data with the demo dataset. `db:reset` drops and recreates the public schema then runs migrations. Both refuse to run when `NODE_ENV=production` unless you explicitly add `ALLOW_PRODUCTION_SEED=true` or `ALLOW_PRODUCTION_RESET=true`. Use them only against disposable or demo databases.

### Docker

From the project root:

```bash
cp .env.example .env
```

Set a URL-safe `POSTGRES_PASSWORD` and a random `JWT_SECRET` of at least 32 characters, then start:

```bash
docker compose up --build -d
```

Open `http://localhost:8080`. nginx serves the frontend and proxies `/api/` to Express. PostgreSQL data persists in a named volume, and migrations run automatically when the API starts. To populate a disposable Docker demo database:

```bash
docker compose exec -e ALLOW_PRODUCTION_SEED=true api node dist/db/seed.js
```

### Tests and builds

For backend tests, copy `backend/.env.test.example` to `backend/.env.test` and set `TEST_DATABASE_URL` to the disposable `jass_test` database. Tests refuse database names that do not end in `_test` and clear application tables during execution.

Run the following separately in `backend/` and `frontend/`:

```bash
npm test
npm run typecheck
npm run lint
npm run format:check
npm run build
```

Current results: **104 backend tests across 12 files** and **148 frontend tests across 17 files**, all passing; typecheck, ESLint, Prettier check and production builds are clean in both packages.

Backend tests run against real PostgreSQL and cover migrations (including the legacy `admin` → `professor` conversion and new constraints), seeding (dataset shape, idempotency, demo logins), authentication, courses, assignments CRUD and locking rules, leader-only group acknowledgements, group lifecycle and course independence, professor analytics scoping/filters/pagination, and error/security middleware.

Frontend tests use Vitest, React Testing Library and MSW, with suites for auth and role redirects, route guards, student courses and course pages, acknowledgment dialogs (individual, leader, member, ungrouped, error paths), groups, and every professor screen (overview, course, assignments list/filters, detail tabs/filters/delete, create/edit forms with validation and locking, students list/pagination, groups and student detail).

---

## Architecture overview

```mermaid
flowchart LR
    subgraph Browser["React 18 + Tailwind v4 SPA"]
      UI["Feature screens\n(student / professor / auth)"] --> Q["TanStack Query hooks\n(cache + invalidation)"]
      Q --> API["fetch wrapper\n(JWT bearer, error envelope)"]
    end
    API -->|HTTPS JSON| EX["Express API /api/v1"]
    subgraph Server["Express layers"]
      EX --> MW["Routes + middleware\nauth · role guard · validation · rate limits"]
      MW --> CT["Controllers"]
      CT --> SV["Services\nbusiness rules + transactions"]
      SV --> RP["Repositories\nparameterised SQL"]
    end
    RP --> DB[("PostgreSQL\nNeon in production")]
```

### Frontend structure (`frontend/src/`)

| Folder | Responsibility |
| --- | --- |
| `features/auth` | Login and registration pages, Zod schemas, password field with show/hide toggle |
| `features/landing` | Public landing page explaining the Round 2 flow |
| `features/student` | `StudentHome` (courses dashboard), `StudentCoursePage`, `StudentAssignmentDetail`, `ConfirmSubmissionDialog`, `StudentGroup` |
| `features/professor` | `ProfessorOverview`, `ProfessorCoursePage`, `ProfessorAssignments`, `ProfessorAssignmentDetail`, `AssignmentFormPage`, `ProfessorGroups`, `ProfessorStudents`, `ProfessorStudentDetail` |
| `routes`, `router.tsx` | Route table, `RequireAuth`, `RequireRole`, `GuestOnly`, role-aware `next` redirect, path helpers |
| `hooks/queries.ts` | All TanStack Query keys, queries and mutations (acknowledge, create/edit/delete assignment, group mutations, professor analytics) |
| `components/ui` | Accessible primitives: `Button`, `Field`/`RadioCard`, `Dialog`/`ConfirmDialog`, `Tabs`, `ProgressBar`, `RollStrip`, `StatusBadge`, `Stamp`, `SubmissionTypeBadge`, `Alert`, `EmptyState`, `ErrorState`, `Skeleton`, `Pagination`, `CopyButton` |
| `components/layout` | `Masthead` (role navigation, mobile row, sign out), `AppShell`, `AuthLayout`, `SkipLink` |
| `context` | `AuthContext` (token bootstrap, session expiry handling, `signIn`/`signOut`) and `ToastContext` |
| `lib` | API client (`jass.token` storage, error parsing), shared DTO types, formatting helpers, query client, `cn` |

Key libraries: React Router, TanStack Query, React Hook Form + Zod, Radix Dialog/Tabs, Lucide icons, Tailwind CSS v4, Fontsource variable fonts.

### Backend structure (`backend/src/`)

| Module | Responsibility |
| --- | --- |
| `modules/auth` | Register (students), login, `/me`; bcrypt hashes, JWT issuance, auth rate limits |
| `modules/courses` | Role-aware course list and detail (student: enrolled courses with own progress and group; professor: taught courses with cohort analytics) |
| `modules/assignments` | Role-aware assignment list/detail, professor CRUD, course/type locking once acknowledgements exist, due-date validation, `COURSE_LOCKED`/`SUBMISSION_TYPE_LOCKED` |
| `modules/submissions` | `POST /assignments/:id/confirm`: individual insert or leader-only group acknowledgement in a transaction; `ALREADY_CONFIRMED`, `GROUP_REQUIRED`, `LEADER_ONLY` |
| `modules/groups` | Course-scoped group lifecycle: create, list, rename, delete, add/remove member, leave with automatic leadership handover; one group per student per course |
| `modules/analytics` | Professor-only overview, groups, students directory (search/course/status/pagination), student detail; all scoped to courses the professor teaches |
| `db` | Connection pool, transaction helper, numbered SQL migrations (`0001`, `0002`), idempotent seed, shared eligibility CTEs, reset/migrate/seed CLIs |
| `middleware` | JWT authentication with live role lookup, `authorize(role)`, Zod request validation, central error handler, request id, rate limiters |

Authentication uses a JWT bearer token (default 7-day expiry, stored in `localStorage` under `jass.token`). Every protected request re-reads the current user's role from PostgreSQL, so role changes take effect immediately. Validation is layered: React Hook Form + Zod on the client, Zod schemas on the server, and CHECK/FK/UNIQUE constraints in PostgreSQL. Server errors share one envelope so the UI can map `fields` back to inputs:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Check the highlighted fields.",
    "fields": { "email": "Enter a valid email address." }
  }
}
```

---

## Database schema and relationships

The schema is defined in [`0001_init.sql`](backend/src/db/migrations/0001_init.sql) and [`0002_course_workflow.sql`](backend/src/db/migrations/0002_course_workflow.sql).

| Table | Purpose and constraints |
| --- | --- |
| `users` | Students and professors; unique email, unique student code for students; `role CHECK (role IN ('student', 'professor'))` |
| `courses` | Code (unique, uppercase), title, description, owning professor (`professor_id`) |
| `course_enrollments` | `(course_id, student_id)` primary key; defines which students see a course and its assignments |
| `groups` | Course-scoped group name and leader (`leader_id`); unique `(course_id, lower(name))`; composite `(id, course_id)` key |
| `group_members` | Membership in a course-scoped group; `PRIMARY KEY (group_id, student_id)` and `UNIQUE (course_id, student_id)` enforce one group per student per course; composite FK keeps group and course consistent |
| `assignments` | Belongs to one course; title, description, due date, OneDrive link, `submission_type IN ('individual', 'group')`, creating professor |
| `submissions` | Individual acknowledgements: `UNIQUE (assignment_id, student_id)`; cascades with the assignment or student |
| `group_acknowledgements` | Group acknowledgements: `PRIMARY KEY (assignment_id, group_id)`, `course_id` tied to both assignment and group by composite FKs, `acknowledged_by` records the leader; cascades when the assignment or group is deleted |

```mermaid
erDiagram
    USERS ||--o{ COURSES : teaches
    USERS ||--o{ COURSE_ENROLLMENTS : enrolls
    COURSES ||--o{ COURSE_ENROLLMENTS : "has student"
    USERS ||--o{ GROUPS : leads
    COURSES ||--o{ GROUPS : contains
    GROUPS ||--o{ GROUP_MEMBERS : has
    USERS ||--o{ GROUP_MEMBERS : joins
    COURSES ||--o{ ASSIGNMENTS : contains
    USERS ||--o{ ASSIGNMENTS : creates
    ASSIGNMENTS ||--o{ SUBMISSIONS : receives
    USERS ||--o{ SUBMISSIONS : acknowledges
    ASSIGNMENTS ||--o{ GROUP_ACKNOWLEDGEMENTS : receives
    GROUPS ||--o{ GROUP_ACKNOWLEDGEMENTS : acknowledges
    USERS ||--o{ GROUP_ACKNOWLEDGEMENTS : "leader acknowledges"
```

**How status is derived**

- An **individual** assignment is acknowledged when a row exists in `submissions` for `(assignment_id, student_id)`. Its timeliness is `late` if `confirmed_at > due_date`, else `on_time`.
- A **group** assignment is acknowledged for a group when a row exists in `group_acknowledgements` for `(assignment_id, group_id)`. Every current member of that group inherits `acknowledged` status, the timestamp and the acknowledging leader; progress counts are computed from current members (a member added later sees the group's existing acknowledgement; a member who leaves stops counting toward the group).
- A student with no group in a course sees group assignments as requiring a group (`GROUP_REQUIRED` from the API); those students count as pending in the professor's eligible cohort so nobody silently disappears from analytics.
- Late/overdue is derived from timestamps at read time, never stored, so moving a due date reclassifies history honestly.

---

## API endpoints

Base path: `/api/v1`. Protected routes require `Authorization: Bearer <token>`. Request bodies use JSON, IDs are UUIDs, and timestamps use ISO 8601 with a time zone.

### Authentication

| Method | Endpoint | Access | Request | Success response |
| --- | --- | --- | --- | --- |
| GET | `/health` | Public | None | `{ status, db }` |
| POST | `/auth/register` | Public | `{ fullName, email, studentCode, password }` | `201 { token, user }` |
| POST | `/auth/login` | Public | `{ email, password }` | `{ token, user }` |
| GET | `/auth/me` | Signed in | None | `{ user }` |

Public registration creates students only. Professor accounts come from the seed.

### Courses

| Method | Endpoint | Access | Success response |
| --- | --- | --- | --- |
| GET | `/courses` | Signed in | Students: enrolled courses with `assignmentCount`, `acknowledgedCount`, `pendingCount`, `overduePendingCount`, `completionPct`, `group`. Professors: taught courses with `studentCount`, `groupCount`, `activeAssignmentCount`, acknowledgement totals and completion |
| GET | `/courses/:id` | Signed in | `{ course }` in the same role-aware shape; `404 COURSE_NOT_FOUND` when the course is not taught by or not enrolled for the caller |

### Assignments and acknowledgements

| Method | Endpoint | Access | Request | Success response |
| --- | --- | --- | --- | --- |
| GET | `/assignments?courseId=` | Signed in | Optional `courseId` | Students: `{ assignments, summary }` for enrolled courses; professors: `{ assignments }` for taught courses |
| GET | `/assignments/:id` | Signed in | None | `{ assignment }` with role-specific detail (student: own status, `canAcknowledge`, `acknowledgeBlockedReason`, group roll; professor: `summary`, `byGroup`, `byStudent`, `hasAcknowledgements`, `totalAcknowledgementCount`) |
| POST | `/assignments` | Professor | `{ courseId, title, description, dueDate, onedriveLink, submissionType }` | `201 { assignment }` |
| PATCH | `/assignments/:id` | Professor | Non-empty subset of the same fields | `{ assignment }`; `409 COURSE_LOCKED` or `409 SUBMISSION_TYPE_LOCKED` once acknowledgements exist |
| DELETE | `/assignments/:id` | Professor | None | `{ deletedId, deletedAcknowledgements }` |
| POST | `/assignments/:id/confirm` | Student | None | `201 { submission: { assignmentId, confirmedAt, timeliness, submissionType, groupId, affectedStudentIds } }` |

Assignment rules: `dueDate` must be at least one minute in the future when created or changed; `onedriveLink` must be a valid `https://` URL; the professor must teach the selected course. Acknowledge errors: `403 LEADER_ONLY` (group member who is not the leader), `409 GROUP_REQUIRED` (student has no group in the course), `409 ALREADY_CONFIRMED` (already recorded), `404 ASSIGNMENT_NOT_FOUND` (missing or not enrolled). Late acknowledgements are accepted and reported as `timeliness: "late"`.

### Groups (students only)

| Method | Endpoint | Request | Success response |
| --- | --- | --- | --- |
| GET | `/groups/me?courseId=` | Optional `courseId` | `{ groups }` — each with `course`, leader, members, `isLeader` and derived group progress |
| POST | `/groups` | `{ courseId, name }` | `201 { group }` |
| PATCH | `/groups/:id` | `{ name }` | `{ group }` |
| DELETE | `/groups/:id` | None | `{ deletedGroupId }` (leader only; group acknowledgements cascade with the group) |
| POST | `/groups/:id/members` | `{ identifier }` — email or student ID | `201 { member }` |
| DELETE | `/groups/:id/members/:studentId` | None | `{ removedStudentId }` |
| POST | `/groups/:id/leave` | None | `{ left, groupDeleted, newLeaderId }` — leadership passes to the longest-standing remaining member |

Group rules: the student must be enrolled in the course; one group per student per course; names are unique per course (case-insensitive); only the group leader can rename, delete, add or remove members (`403 NOT_GROUP_LEADER` otherwise); targeted duplicates return `GROUP_NAME_TAKEN`, `ALREADY_IN_GROUP`, `STUDENT_IN_ANOTHER_GROUP`, `NOT_ENROLLED`, `SELF_ADD` or `REMOVE_SELF` as appropriate.

### Professor analytics (professors only)

| Method | Endpoint | Query | Success response |
| --- | --- | --- | --- |
| GET | `/professor/overview` | None | `{ counts, completion, dueSoon, attentionGroups, recentConfirmations }` scoped to the professor's courses |
| GET | `/professor/groups` | `courseId?` | `{ groups }` with course, leader, members, expected/confirmed acknowledgements and completion |
| GET | `/professor/students` | `search?`, `courseId?`, `status?`, `page?`, `limit?` | `{ data, meta: { page, limit, total, totalPages } }` |
| GET | `/professor/students/:id` | None | `{ student, groups, assignments }` for a student enrolled in the professor's courses |

Student filters: `status` is one of `complete`, `in_progress`, `not_started` or `no_assignments` (students with no eligible assignments in the professor's courses); `limit` defaults to 20 with a maximum of 50. Students not enrolled in any course the professor teaches return `404 STUDENT_NOT_FOUND`.

### Error handling

Common statuses: `400` malformed JSON, `401` invalid credentials or session, `403` insufficient permissions (`FORBIDDEN`, `LEADER_ONLY`, `NOT_GROUP_LEADER`), `404` unavailable resource, `409` state conflict, `422` validation failure and `429` rate limit exceeded. The health endpoint returns `503 { status: "degraded", db: "down" }` if its database check fails.

---

## Key design and deployment decisions

- **Group acknowledgement is a group-level fact.** Storing one row per `(assignment, group)` acknowledged by the leader means the whole group's status changes atomically, there is no way for members to disagree, and the API can reject non-leaders with a single check. The trade-off is that removing the leader from the group deletes nothing — leadership transfers, but the recorded acknowledgement names the leader who performed it.
- **Course scope everywhere.** Enrollment decides visibility for students; `courses.professor_id` decides visibility for professors. Assignment reads for the wrong course return 404, so private course ids cannot be probed.
- **Editable shape is locked once history exists.** Changing an assignment's course or submission type after acknowledgements would orphan or reinterpret records, so the UI disables both and the API returns `409 COURSE_LOCKED` / `409 SUBMISSION_TYPE_LOCKED`. Title, description, link and due date remain editable.
- **Derived statuses, never stored flags.** Due state, timeliness and completion percentages are computed from timestamps and current membership in SQL. That keeps analytics consistent across student, course and professor views without cron jobs or denormalised counters.
- **External file storage.** OneDrive handles uploads; JASS stores a link and the acknowledgement. It does not accept or verify files.
- **Security.** Passwords are bcrypt hashes; JWTs are verified on every request and checked against the live user row; Zod validates all input; SQL is parameterised; CORS uses an explicit allowlist; auth and confirmation endpoints are rate-limited. Tokens live in `localStorage`, which requires keeping the frontend free of injected scripts.
- **Deployment.** The frontend and API are separate Vercel projects with root directories `frontend` and `backend`. The live API runs on Vercel via `backend/app.mjs` and uses Neon PostgreSQL with TLS. Set `VITE_API_URL=https://joineazy-api-six.vercel.app/api/v1` on the frontend; on the backend set `DATABASE_URL`, `DATABASE_SSL=true`, `JWT_SECRET` (32+ chars), `CORS_ORIGINS=https://joineazy-assessment.vercel.app`, `NODE_ENV=production` and `TRUST_PROXY=1`. SPA rewrites are included for Vercel. Run `npm run db:migrate` before deploying a new API build; `npm run db:reset` and `npm run db:seed` are intended for disposable/demo databases only. The optional Docker path uses `backend/Dockerfile` with migrations run on startup.
