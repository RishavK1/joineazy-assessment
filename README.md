# Joineazy Assignment Desk

A role-based application for student groups and assignment submission tracking, built with React, Tailwind CSS, Express, PostgreSQL and JWT authentication.

**Live app:** https://joineazy-assessment.vercel.app

**API:** https://joineazy-api-six.vercel.app/api/v1

![Student overview with demo data](frontend/public/screenshot-student-overview.png)

## Overview of implementation

Students can register, create a group, add members by email or student ID, view eligible assignments and access their OneDrive submission links. After uploading externally, each student confirms submission through a two-step dialog. Progress bars, member rolls and status badges show group completion.

Professors can create, edit and delete assignments, target all students or selected groups, and track confirmations by group and student. The dashboard includes completion summaries, upcoming deadlines, overdue work and recent confirmations.

The app records confirmations only; files are uploaded to OneDrive, not to this application.

### Demo accounts

Available after running the seed script:

| Role                  | Email                         | Password           |
| --------------------- | ----------------------------- | ------------------ |
| Professor             | `professor@college.test`      | `DemoProf!2026`    |
| Student, Atlas owner  | `aarav.nair@college.test`     | `DemoStudent!2026` |
| Student, Atlas member | `bhavna.rao@college.test`     | `DemoStudent!2026` |
| Student, no group     | `kabir.malhotra@college.test` | `DemoStudent!2026` |

The seed includes 12 students, 3 groups, 5 assignments and 26 confirmations. Seeded OneDrive links are placeholders; replace them with real folder links for a working upload demonstration. Credentials can be overridden through the backend seed environment variables.

## Setup and run instructions

### Local development

Requires Node.js 22.12 or later, npm and a running PostgreSQL instance.

Create development and disposable test databases using your PostgreSQL account:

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

| Variable       | Value                                                      |
| -------------- | ---------------------------------------------------------- |
| `DATABASE_URL` | Your PostgreSQL connection string for `jass_dev`           |
| `JWT_SECRET`   | A random secret of at least 32 characters                  |
| `CORS_ORIGINS` | `http://localhost:5173`                                    |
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

**Data safety:** `db:seed` replaces application data with the demo dataset. `db:reset` drops and recreates the public schema. Use them only against disposable databases.

### Docker

From the project root:

```bash
cp .env.example .env
```

Set a URL-safe `POSTGRES_PASSWORD` and a random `JWT_SECRET` of at least 32 characters, then start:

```bash
docker compose up --build -d
```

Open `http://localhost:8080`. nginx serves the frontend and proxies `/api/` to Express. PostgreSQL data persists in a named volume, and migrations run automatically when the API starts.

To populate a disposable Docker demo database:

```bash
docker compose exec -e ALLOW_PRODUCTION_SEED=true api node dist/db/seed.js
```

This command replaces all application data. The explicit flag is required because the API container uses production mode.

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

The backend uses Vitest and Supertest with real PostgreSQL. The frontend uses Vitest, React Testing Library and MSW. Current results: **161 backend tests and 113 frontend tests passing**.

## API endpoint details

Base path: `/api/v1`. Protected routes require `Authorization: Bearer <token>`. Request bodies use JSON, IDs are UUIDs, and timestamps use ISO 8601 with a time zone.

### Authentication

| Method | Endpoint         | Access    | Request                                      | Success response      |
| ------ | ---------------- | --------- | -------------------------------------------- | --------------------- |
| GET    | `/health`        | Public    | None                                         | `{ status, db }`      |
| POST   | `/auth/register` | Public    | `{ fullName, email, studentCode, password }` | `201 { token, user }` |
| POST   | `/auth/login`    | Public    | `{ email, password }`                        | `{ token, user }`     |
| GET    | `/auth/me`       | Signed in | None                                         | `{ user }`            |

Public registration creates students only. Professor accounts are provided by the seed script.

### Groups

All routes are student-only. Renaming, deleting and member management require group ownership.

| Method | Endpoint                         | Request                                         | Success response                                                                         |
| ------ | -------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| GET    | `/groups/me`                     | None                                            | `{ group }`, or `{ group: null }`                                                        |
| POST   | `/groups`                        | `{ name }`                                      | `201 { group }`                                                                          |
| PATCH  | `/groups/:id`                    | `{ name }`                                      | `{ group }`                                                                              |
| DELETE | `/groups/:id`                    | None                                            | `{ deletedGroupId, releasedAssignmentCount, releasedConfirmationCount }`                 |
| POST   | `/groups/:id/members`            | `{ identifier }` containing email or student ID | `201 { member }`                                                                         |
| DELETE | `/groups/:id/members/:studentId` | None                                            | `{ removedStudentId }`                                                                   |
| POST   | `/groups/:id/leave`              | None                                            | `{ left, groupDeleted, newOwnerId, releasedAssignmentCount, releasedConfirmationCount }` |

### Assignments

| Method | Endpoint                   | Access    | Request                               | Success response                                                               |
| ------ | -------------------------- | --------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| GET    | `/assignments`             | Signed in | None                                  | Student: `{ assignments, hiddenCount, summary }`; professor: `{ assignments }` |
| GET    | `/assignments/:id`         | Signed in | None                                  | `{ assignment }`, with role-specific progress details                          |
| POST   | `/assignments`             | Professor | Assignment fields below               | `201 { assignment }`                                                           |
| PATCH  | `/assignments/:id`         | Professor | Non-empty subset of assignment fields | `{ assignment }`                                                               |
| DELETE | `/assignments/:id`         | Professor | None                                  | `{ deletedId, deletedConfirmations }`                                          |
| POST   | `/assignments/:id/confirm` | Student   | None                                  | `201 { submission: { assignmentId, confirmedAt, timeliness } }`                |

Assignment fields: `title`, `description`, `dueDate`, `onedriveLink` and `target`. Target is either `{ "type": "all" }` or `{ "type": "groups", "groupIds": ["<group-uuid>"] }`.

New or changed due dates must be at least one minute in the future. Links must be valid HTTPS URLs. Students can only read and confirm eligible assignments. Duplicate confirmations return `409 ALREADY_CONFIRMED`; late confirmation is accepted with `timeliness: "late"`.

### Professor analytics

| Method | Endpoint              | Query                                          | Success response                                                        |
| ------ | --------------------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| GET    | `/admin/overview`     | None                                           | `{ counts, completion, dueSoon, attentionGroups, recentConfirmations }` |
| GET    | `/admin/groups`       | None                                           | `{ groups }` with membership and completion totals                      |
| GET    | `/admin/students`     | `search`, `groupId`, `status`, `page`, `limit` | `{ data, meta: { page, limit, total, totalPages } }`                    |
| GET    | `/admin/students/:id` | None                                           | `{ student, assignments }`                                              |

Student filters accept a group UUID or `none`, and statuses `complete`, `in_progress`, `not_started` or `no_assignments`. Pagination defaults to page 1 with 20 results; the maximum page size is 50.

### Errors

Application errors use a consistent envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Check the highlighted fields.",
    "fields": { "email": "Enter a valid email address." }
  }
}
```

Common statuses: `400` malformed JSON, `401` invalid credentials or session, `403` insufficient permissions, `404` unavailable resource, `409` state conflict, `422` validation failure and `429` rate limit exceeded. The health endpoint returns `503 { status: "degraded", db: "down" }` if its database check fails.

## Database schema and relationships

The schema is defined in [`0001_init.sql`](backend/src/db/migrations/0001_init.sql).

| Table               | Purpose and constraints                                                               |
| ------------------- | ------------------------------------------------------------------------------------- |
| `users`             | Student and professor accounts, password hashes, unique email and student ID          |
| `groups`            | Group name and owner; names are unique case-insensitively                             |
| `group_members`     | Membership and join time; unique `student_id` enforces one group per student          |
| `assignments`       | Title, description, due date, OneDrive link, target type and professor who created it |
| `assignment_groups` | Many-to-many relationship between assignments and targeted groups                     |
| `submissions`       | Confirmation time; unique `(assignment_id, student_id)` prevents duplicates           |

```mermaid
erDiagram
    USERS ||--o{ GROUPS : owns
    USERS ||--o| GROUP_MEMBERS : joins
    GROUPS ||--o{ GROUP_MEMBERS : contains
    USERS ||--o{ ASSIGNMENTS : creates
    ASSIGNMENTS ||--o{ ASSIGNMENT_GROUPS : targets
    GROUPS ||--o{ ASSIGNMENT_GROUPS : receives
    USERS ||--o{ SUBMISSIONS : confirms
    ASSIGNMENTS ||--o{ SUBMISSIONS : receives
```

Group progress is calculated from current members' individual confirmations. Leaving or deleting a group preserves confirmation records, but visibility and analytics follow current eligibility. Deleting an assignment cascades to its targets and confirmations. Migration versions are tracked separately in `schema_migrations`.

## Architecture overview

```text
React + Tailwind frontend
    |
    | JSON requests with a JWT bearer token
    v
Express API
    Routes and middleware: authentication, authorization, validation
    Controllers: HTTP responses
    Services: business rules and transactions
    Repositories: parameterized SQL through pg
    |
    v
PostgreSQL
```

The frontend uses React Router for role-based navigation, TanStack Query for server state, and React Hook Form with Zod for form validation. The backend validates requests, verifies JWTs and reads the current user role from PostgreSQL before protected operations.

Code is separated into `frontend/` and `backend/`, with feature modules for authentication, groups, assignments, submissions and analytics. Docker Compose runs PostgreSQL, the API and an nginx frontend.

## Key design and deployment decisions

- **Individual confirmations, shared group progress:** one confirmation per student and assignment supports both student-wise and group-wise tracking without duplicate records.
- **External file storage:** OneDrive handles uploads; the application stores links and confirmations only. It does not verify uploaded files.
- **Deadline handling:** late confirmations remain possible and are labelled. Status and timeliness are derived from timestamps; changing a due date can reclassify existing confirmations.
- **Database integrity:** PostgreSQL constraints prevent duplicate membership and confirmations. Transactions protect multi-table changes, and numbered SQL migrations manage the schema.
- **Deployment:** the frontend can be hosted on Vercel or Netlify, while Express runs on a Node or Docker host with managed PostgreSQL. JWT bearer authentication supports this split, with an explicit CORS allowlist. Tokens are stored in localStorage, which requires protecting the frontend against injected scripts.

For Vercel, use `frontend` as the root, `npm run build` as the build command and `dist` as the output directory. Set `VITE_API_URL=https://<api-host>/api/v1`. SPA rewrites are included for Vercel and Netlify.

The live API runs on Vercel using `backend/app.mjs`, with PostgreSQL hosted on Neon's free plan. The frontend and API are separate Vercel projects with root directories `frontend` and `backend`. Run database migrations before deploying the Vercel API.

For a Docker deployment instead, use `backend/Dockerfile` with `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production`, the appropriate database TLS setting and `CORS_ORIGINS=https://<frontend-host>`. Set `TRUST_PROXY` to match the hosting proxy configuration. The Docker server runs migrations on startup.
