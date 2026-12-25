import { ACKNOWLEDGED_PAIRS_CTE, ACKNOWLEDGEMENT_CTES } from '../../db/eligibility.js';
import type { Queryable } from '../../db/query.js';
import {
  completionPct,
  isoOrNull,
  studentAssignmentStatus,
  timelinessOf,
  type AssignmentState,
  type StudentAssignmentStatus,
  type Timeliness,
} from '../../lib/progress.js';
import type { SubmissionType } from '../assignments/assignments.schemas.js';
import type { StudentProgressStatus, StudentsQuery } from './analytics.schemas.js';

export interface CourseRef {
  id: string;
  code: string;
  title: string;
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

export interface AdminOverview {
  counts: {
    courses: number;
    students: number;
    groups: number;
    assignments: number;
    activeAssignments: number;
  };
  completion: { confirmed: number; expected: number; pct: number };
  dueSoon: Array<{
    id: string;
    title: string;
    course: CourseRef;
    dueDate: string;
    pendingCount: number;
    eligibleCount: number;
  }>;
  attentionGroups: Array<{
    id: string;
    name: string;
    courseCode: string;
    memberCount: number;
    pendingCount: number;
    overduePendingCount: number;
  }>;
  recentConfirmations: Array<{
    submissionId: string;
    actorName: string;
    groupLabel: string | null;
    assignmentId: string;
    assignmentTitle: string;
    courseCode: string;
    confirmedAt: string;
    timeliness: Timeliness;
  }>;
}

export async function getAdminOverview(db: Queryable, professorId: string): Promise<AdminOverview> {
  const [countsResult, completionResult, dueSoonResult, attentionResult, recentResult] =
    await Promise.all([
      db.query<{
        courses: number;
        students: number;
        groups: number;
        assignments: number;
        active_assignments: number;
      }>(
        `SELECT
           (SELECT count(*)::int FROM courses WHERE professor_id = $1) AS courses,
           (SELECT count(DISTINCT ce.student_id)::int
              FROM course_enrollments ce
              JOIN courses c ON c.id = ce.course_id
             WHERE c.professor_id = $1) AS students,
           (SELECT count(*)::int
              FROM groups g JOIN courses c ON c.id = g.course_id
             WHERE c.professor_id = $1) AS groups,
           (SELECT count(*)::int
              FROM assignments a JOIN courses c ON c.id = a.course_id
             WHERE c.professor_id = $1) AS assignments,
           (SELECT count(*)::int
              FROM assignments a JOIN courses c ON c.id = a.course_id
             WHERE c.professor_id = $1 AND a.due_date > now()) AS active_assignments`,
        [professorId],
      ),
      db.query<{ expected: number; confirmed: number }>(
        `WITH ${ACKNOWLEDGEMENT_CTES}
         SELECT count(e.student_id)::int AS expected,
                count(ap.assignment_id)::int AS confirmed
         FROM assignments a
         JOIN courses c ON c.id = a.course_id AND c.professor_id = $1
         LEFT JOIN eligible_pairs e ON e.assignment_id = a.id
         LEFT JOIN acknowledged_pairs ap
           ON ap.assignment_id = a.id AND ap.student_id = e.student_id`,
        [professorId],
      ),
      db.query<{
        id: string;
        title: string;
        course_id: string;
        course_code: string;
        course_title: string;
        due_date: Date;
        pending_count: number;
        eligible_count: number;
      }>(
        `WITH ${ACKNOWLEDGED_PAIRS_CTE}
         SELECT a.id, a.title, c.id AS course_id, c.code AS course_code, c.title AS course_title,
                a.due_date,
                count(ce.student_id) FILTER (WHERE ap.assignment_id IS NULL)::int AS pending_count,
                count(*)::int AS eligible_count
         FROM assignments a
         JOIN courses c ON c.id = a.course_id AND c.professor_id = $1
         JOIN course_enrollments ce ON ce.course_id = a.course_id
         LEFT JOIN acknowledged_pairs ap
           ON ap.assignment_id = a.id AND ap.student_id = ce.student_id
         WHERE a.due_date > now() AND a.due_date <= now() + interval '48 hours'
         GROUP BY a.id, c.id
         ORDER BY a.due_date ASC, a.id ASC`,
        [professorId],
      ),
      db.query<{
        id: string;
        name: string;
        course_code: string;
        member_count: number;
        pending_count: number;
        overdue_pending_count: number;
      }>(
        `WITH ${ACKNOWLEDGED_PAIRS_CTE},
         scoped AS (
           SELECT a.id AS assignment_id, a.course_id, a.due_date, ce.student_id
           FROM assignments a
           JOIN courses c ON c.id = a.course_id AND c.professor_id = $1
           JOIN course_enrollments ce ON ce.course_id = a.course_id
           WHERE a.due_date <= now() + interval '48 hours'
         )
         SELECT g.id, g.name, c.code AS course_code,
                (SELECT count(*)::int FROM group_members m WHERE m.group_id = g.id) AS member_count,
                count(s.assignment_id) FILTER (WHERE ap.assignment_id IS NULL)::int AS pending_count,
                count(s.assignment_id) FILTER (
                  WHERE ap.assignment_id IS NULL AND s.due_date <= now()
                )::int AS overdue_pending_count
         FROM scoped s
         JOIN group_members gm ON gm.student_id = s.student_id AND gm.course_id = s.course_id
         JOIN groups g ON g.id = gm.group_id
         JOIN courses c ON c.id = g.course_id
         LEFT JOIN acknowledged_pairs ap
           ON ap.assignment_id = s.assignment_id AND ap.student_id = s.student_id
         GROUP BY g.id, c.code
         HAVING count(s.assignment_id) FILTER (WHERE ap.assignment_id IS NULL) > 0
         ORDER BY overdue_pending_count DESC, pending_count DESC, lower(g.name) ASC, g.id ASC
         LIMIT 5`,
        [professorId],
      ),
      db.query<{
        submission_id: string;
        actor_name: string;
        group_label: string | null;
        assignment_id: string;
        assignment_title: string;
        course_code: string;
        confirmed_at: Date;
        is_late: boolean;
      }>(
        `SELECT activity.submission_id, activity.actor_name, activity.group_label,
                activity.assignment_id, activity.assignment_title, activity.course_code,
                activity.confirmed_at, (activity.confirmed_at > activity.due_date) AS is_late
         FROM (
           SELECT s.id::text AS submission_id, u.full_name AS actor_name,
                  NULL::text AS group_label,
                  a.id AS assignment_id, a.title AS assignment_title, c.code AS course_code,
                  s.confirmed_at, a.due_date
           FROM submissions s
           JOIN assignments a ON a.id = s.assignment_id
           JOIN courses c ON c.id = a.course_id AND c.professor_id = $1
           JOIN users u ON u.id = s.student_id
           UNION ALL
           SELECT ga.assignment_id::text || ':' || ga.group_id::text AS submission_id,
                  u.full_name AS actor_name, g.name AS group_label,
                  a.id AS assignment_id, a.title AS assignment_title, c.code AS course_code,
                  ga.acknowledged_at AS confirmed_at, a.due_date
           FROM group_acknowledgements ga
           JOIN assignments a ON a.id = ga.assignment_id
           JOIN courses c ON c.id = a.course_id AND c.professor_id = $1
           JOIN groups g ON g.id = ga.group_id
           JOIN users u ON u.id = ga.acknowledged_by
         ) activity
         ORDER BY activity.confirmed_at DESC, activity.submission_id DESC
         LIMIT 6`,
        [professorId],
      ),
    ]);

  const counts = countsResult.rows[0]!;
  const completion = completionResult.rows[0]!;

  return {
    counts: {
      courses: counts.courses,
      students: counts.students,
      groups: counts.groups,
      assignments: counts.assignments,
      activeAssignments: counts.active_assignments,
    },
    completion: {
      confirmed: completion.confirmed,
      expected: completion.expected,
      pct: completionPct(completion.confirmed, completion.expected),
    },
    dueSoon: dueSoonResult.rows.map((row) => ({
      id: row.id,
      title: row.title,
      course: { id: row.course_id, code: row.course_code, title: row.course_title },
      dueDate: row.due_date.toISOString(),
      pendingCount: row.pending_count,
      eligibleCount: row.eligible_count,
    })),
    attentionGroups: attentionResult.rows.map((row) => ({
      id: row.id,
      name: row.name,
      courseCode: row.course_code,
      memberCount: row.member_count,
      pendingCount: row.pending_count,
      overduePendingCount: row.overdue_pending_count,
    })),
    recentConfirmations: recentResult.rows.map((row) => ({
      submissionId: row.submission_id,
      actorName: row.actor_name,
      groupLabel: row.group_label,
      assignmentId: row.assignment_id,
      assignmentTitle: row.assignment_title,
      courseCode: row.course_code,
      confirmedAt: row.confirmed_at.toISOString(),
      timeliness: row.is_late ? 'late' : 'on_time',
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Groups                                                              */
/* ------------------------------------------------------------------ */

export interface AdminGroupMember {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  isLeader: boolean;
}

export interface AdminGroupListItem {
  id: string;
  name: string;
  course: CourseRef;
  leaderName: string;
  memberCount: number;
  createdAt: string;
  expectedConfirmations: number;
  confirmedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  members: AdminGroupMember[];
}

export async function listAdminGroups(
  db: Queryable,
  professorId: string,
  courseId: string | null = null,
): Promise<AdminGroupListItem[]> {
  const [result, membersResult] = await Promise.all([
    db.query<{
      id: string;
      name: string;
      course_id: string;
      course_code: string;
      course_title: string;
      leader_name: string;
      member_count: number;
      created_at: Date;
      expected_confirmations: number;
      confirmed_count: number;
      pending_count: number;
      overdue_pending_count: number;
    }>(
      `WITH ${ACKNOWLEDGEMENT_CTES},
       group_expected AS (
         SELECT gm.group_id, a.id AS assignment_id, a.due_date, ap.confirmed_at
         FROM group_members gm
         JOIN groups g ON g.id = gm.group_id
         JOIN courses c ON c.id = g.course_id AND c.professor_id = $1
         JOIN eligible_pairs e ON e.student_id = gm.student_id AND e.course_id = g.course_id
         JOIN assignments a ON a.id = e.assignment_id
         LEFT JOIN acknowledged_pairs ap
           ON ap.assignment_id = a.id AND ap.student_id = gm.student_id
         WHERE ($2::uuid IS NULL OR g.course_id = $2)
       )
       SELECT g.id, g.name, c.id AS course_id, c.code AS course_code, c.title AS course_title,
              leader.full_name AS leader_name, g.created_at,
              (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
              count(ge.assignment_id)::int AS expected_confirmations,
              count(ge.confirmed_at)::int AS confirmed_count,
              count(ge.assignment_id) FILTER (WHERE ge.confirmed_at IS NULL)::int AS pending_count,
              count(ge.assignment_id) FILTER (
                WHERE ge.confirmed_at IS NULL AND ge.due_date <= now()
              )::int AS overdue_pending_count
       FROM groups g
       JOIN courses c ON c.id = g.course_id AND c.professor_id = $1
       JOIN users leader ON leader.id = g.leader_id
       LEFT JOIN group_expected ge ON ge.group_id = g.id
       WHERE ($2::uuid IS NULL OR g.course_id = $2)
       GROUP BY g.id, c.id, leader.full_name
       ORDER BY c.code ASC, lower(g.name) ASC, g.id ASC`,
      [professorId, courseId],
    ),
    db.query<{
      group_id: string;
      id: string;
      full_name: string;
      email: string;
      student_code: string | null;
      is_leader: boolean;
    }>(
      `SELECT gm.group_id, u.id, u.full_name, u.email, u.student_code,
              (g.leader_id = u.id) AS is_leader
       FROM group_members gm
       JOIN groups g ON g.id = gm.group_id
       JOIN courses c ON c.id = g.course_id AND c.professor_id = $1
       JOIN users u ON u.id = gm.student_id
       WHERE ($2::uuid IS NULL OR g.course_id = $2)
       ORDER BY gm.group_id,
                (g.leader_id = u.id) DESC,
                gm.joined_at ASC,
                u.full_name ASC,
                u.id ASC`,
      [professorId, courseId],
    ),
  ]);

  const membersByGroup = new Map<string, AdminGroupMember[]>();
  for (const member of membersResult.rows) {
    const list = membersByGroup.get(member.group_id) ?? [];
    list.push({
      id: member.id,
      fullName: member.full_name,
      email: member.email,
      studentCode: member.student_code,
      isLeader: member.is_leader,
    });
    membersByGroup.set(member.group_id, list);
  }

  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    course: { id: row.course_id, code: row.course_code, title: row.course_title },
    leaderName: row.leader_name,
    memberCount: row.member_count,
    createdAt: row.created_at.toISOString(),
    expectedConfirmations: row.expected_confirmations,
    confirmedCount: row.confirmed_count,
    pendingCount: row.pending_count,
    overduePendingCount: row.overdue_pending_count,
    completionPct: completionPct(row.confirmed_count, row.expected_confirmations),
    members: membersByGroup.get(row.id) ?? [],
  }));
}

/* ------------------------------------------------------------------ */
/* Students list                                                       */
/* ------------------------------------------------------------------ */

export interface AdminStudentListItem {
  id: string;
  fullName: string;
  studentCode: string | null;
  email: string;
  courseCount: number;
  eligibleCount: number;
  confirmedCount: number;
  completionPct: number;
  status: StudentProgressStatus;
}

export interface StudentsPage {
  data: AdminStudentListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export async function listAdminStudents(
  db: Queryable,
  professorId: string,
  query: StudentsQuery,
): Promise<StudentsPage> {
  const courseId = query.courseId ?? null;
  const search = query.search ? `%${escapeLike(query.search)}%` : null;
  const status = query.status ?? null;
  const limit = query.limit;
  const offset = (query.page - 1) * query.limit;

  const cte = `WITH ${ACKNOWLEDGEMENT_CTES},
     scoped_eligible AS (
       SELECT e.student_id, e.assignment_id, a.course_id
       FROM eligible_pairs e
       JOIN assignments a ON a.id = e.assignment_id
       JOIN courses c ON c.id = a.course_id AND c.professor_id = $1
       WHERE ($2::uuid IS NULL OR a.course_id = $2)
     ),
     student_stats AS (
       SELECT u.id, u.full_name, u.student_code, u.email,
              (SELECT count(*)::int
                 FROM course_enrollments ce
                 JOIN courses c ON c.id = ce.course_id AND c.professor_id = $1
                WHERE ce.student_id = u.id
                  AND ($2::uuid IS NULL OR ce.course_id = $2)) AS course_count,
              count(DISTINCT se.assignment_id)::int AS eligible_count,
              count(DISTINCT se.assignment_id)
                FILTER (WHERE ap.assignment_id IS NOT NULL)::int AS confirmed_count
       FROM users u
       JOIN course_enrollments ce0 ON ce0.student_id = u.id
       JOIN courses c0 ON c0.id = ce0.course_id AND c0.professor_id = $1
       LEFT JOIN scoped_eligible se ON se.student_id = u.id
       LEFT JOIN acknowledged_pairs ap
         ON ap.assignment_id = se.assignment_id AND ap.student_id = u.id
       WHERE u.role = 'student'
         AND ($2::uuid IS NULL OR c0.id = $2)
         AND ($3::text IS NULL
              OR u.full_name ILIKE $3 ESCAPE '\\'
              OR u.email ILIKE $3 ESCAPE '\\'
              OR coalesce(u.student_code, '') ILIKE $3 ESCAPE '\\')
       GROUP BY u.id
     ),
     classified AS (
       SELECT *,
              CASE
                WHEN eligible_count = 0 THEN 'no_assignments'
                WHEN confirmed_count >= eligible_count THEN 'complete'
                WHEN confirmed_count = 0 THEN 'not_started'
                ELSE 'in_progress'
              END AS status
       FROM student_stats
     )`;

  const params = [professorId, courseId, search, status, limit, offset];
  const [result, countResult] = await Promise.all([
    db.query<{
      id: string;
      full_name: string;
      student_code: string | null;
      email: string;
      course_count: number;
      eligible_count: number;
      confirmed_count: number;
      status: StudentProgressStatus;
    }>(
      `${cte}
       SELECT *
       FROM classified
       WHERE ($4::text IS NULL OR status = $4)
       ORDER BY full_name ASC, id ASC
       LIMIT $5 OFFSET $6`,
      params,
    ),
    db.query<{ total: number }>(
      `${cte}
       SELECT count(*)::int AS total
       FROM classified
       WHERE ($4::text IS NULL OR status = $4)`,
      params.slice(0, 4),
    ),
  ]);

  const total = countResult.rows[0]?.total ?? 0;
  return {
    data: result.rows.map((row) => ({
      id: row.id,
      fullName: row.full_name,
      studentCode: row.student_code,
      email: row.email,
      courseCount: row.course_count,
      eligibleCount: row.eligible_count,
      confirmedCount: row.confirmed_count,
      completionPct: completionPct(row.confirmed_count, row.eligible_count),
      status: row.status,
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

/* ------------------------------------------------------------------ */
/* Student detail                                                      */
/* ------------------------------------------------------------------ */

export interface AdminStudentDetail {
  student: {
    id: string;
    fullName: string;
    email: string;
    studentCode: string | null;
    createdAt: string;
    courseCount: number;
    eligibleCount: number;
    confirmedCount: number;
    completionPct: number;
  };
  groups: Array<{ id: string; name: string; course: CourseRef; isLeader: boolean }>;
  assignments: Array<{
    id: string;
    title: string;
    course: CourseRef;
    submissionType: SubmissionType;
    dueDate: string;
    state: AssignmentState;
    status: StudentAssignmentStatus;
    confirmedAt: string | null;
    timeliness: Timeliness | null;
  }>;
}

export async function getAdminStudentDetail(
  db: Queryable,
  professorId: string,
  studentId: string,
): Promise<AdminStudentDetail | null> {
  const studentResult = await db.query<{
    id: string;
    full_name: string;
    email: string;
    student_code: string | null;
    created_at: Date;
  }>(
    `SELECT u.id, u.full_name, u.email, u.student_code, u.created_at
     FROM users u
     WHERE u.id = $1
       AND u.role = 'student'
       AND EXISTS (
         SELECT 1 FROM course_enrollments ce
         JOIN courses c ON c.id = ce.course_id
         WHERE ce.student_id = u.id AND c.professor_id = $2
       )`,
    [studentId, professorId],
  );
  const student = studentResult.rows[0];
  if (!student) return null;

  const [assignmentsResult, groupsResult, coursesCountResult] = await Promise.all([
    db.query<{
      id: string;
      title: string;
      course_id: string;
      course_code: string;
      course_title: string;
      submission_type: SubmissionType;
      due_date: Date;
      confirmed_at: Date | null;
      is_closed: boolean;
    }>(
      `WITH ${ACKNOWLEDGEMENT_CTES}
       SELECT a.id, a.title, c.id AS course_id, c.code AS course_code,
              c.title AS course_title, a.submission_type, a.due_date,
              ap.confirmed_at, (a.due_date <= now()) AS is_closed
       FROM eligible_pairs e
       JOIN assignments a ON a.id = e.assignment_id
       JOIN courses c ON c.id = a.course_id AND c.professor_id = $2
       LEFT JOIN acknowledged_pairs ap
         ON ap.assignment_id = a.id AND ap.student_id = e.student_id
       WHERE e.student_id = $1
       ORDER BY a.due_date ASC, a.id ASC`,
      [studentId, professorId],
    ),
    db.query<{
      id: string;
      name: string;
      leader_id: string;
      course_id: string;
      course_code: string;
      course_title: string;
    }>(
      `SELECT g.id, g.name, g.leader_id,
              c.id AS course_id, c.code AS course_code, c.title AS course_title
       FROM group_members gm
       JOIN groups g ON g.id = gm.group_id
       JOIN courses c ON c.id = g.course_id AND c.professor_id = $2
       WHERE gm.student_id = $1
       ORDER BY c.code ASC, lower(g.name) ASC`,
      [studentId, professorId],
    ),
    db.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM course_enrollments ce
       JOIN courses c ON c.id = ce.course_id
       WHERE ce.student_id = $1 AND c.professor_id = $2`,
      [studentId, professorId],
    ),
  ]);

  const assignments: AdminStudentDetail['assignments'] = assignmentsResult.rows.map((row) => ({
    id: row.id,
    title: row.title,
    course: { id: row.course_id, code: row.course_code, title: row.course_title },
    submissionType: row.submission_type,
    dueDate: row.due_date.toISOString(),
    state: row.is_closed ? 'closed' : 'active',
    status: studentAssignmentStatus(row.confirmed_at, row.due_date, row.is_closed),
    confirmedAt: isoOrNull(row.confirmed_at),
    timeliness: timelinessOf(row.confirmed_at, row.due_date),
  }));

  const eligibleCount = assignments.length;
  const confirmedCount = assignments.filter((item) => item.confirmedAt !== null).length;

  return {
    student: {
      id: student.id,
      fullName: student.full_name,
      email: student.email,
      studentCode: student.student_code,
      createdAt: student.created_at.toISOString(),
      courseCount: coursesCountResult.rows[0]?.count ?? 0,
      eligibleCount,
      confirmedCount,
      completionPct: completionPct(confirmedCount, eligibleCount),
    },
    groups: groupsResult.rows.map((row) => ({
      id: row.id,
      name: row.name,
      course: { id: row.course_id, code: row.course_code, title: row.course_title },
      isLeader: row.leader_id === studentId,
    })),
    assignments,
  };
}
