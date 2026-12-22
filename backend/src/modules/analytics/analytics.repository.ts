import { ELIGIBLE_PAIRS_CTE } from '../../db/eligibility.js';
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
import type { StudentProgressStatus, StudentsQuery } from './analytics.schemas.js';

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

export interface AdminOverview {
  counts: {
    students: number;
    groups: number;
    assignments: number;
    activeAssignments: number;
  };
  completion: { confirmed: number; expected: number; pct: number };
  dueSoon: Array<{
    id: string;
    title: string;
    dueDate: string;
    pendingCount: number;
    eligibleCount: number;
  }>;
  attentionGroups: Array<{
    id: string;
    name: string;
    memberCount: number;
    pendingCount: number;
    overduePendingCount: number;
  }>;
  recentConfirmations: Array<{
    submissionId: string;
    studentName: string;
    assignmentId: string;
    assignmentTitle: string;
    confirmedAt: string;
    timeliness: Timeliness;
  }>;
}

export async function getAdminOverview(db: Queryable): Promise<AdminOverview> {
  const [countsResult, completionResult, dueSoonResult, attentionResult, recentResult] =
    await Promise.all([
      db.query<{
        students: number;
        groups: number;
        assignments: number;
        active_assignments: number;
      }>(
        `SELECT
           (SELECT count(*)::int FROM users WHERE role = 'student') AS students,
           (SELECT count(*)::int FROM groups) AS groups,
           (SELECT count(*)::int FROM assignments) AS assignments,
           (SELECT count(*)::int FROM assignments WHERE due_date > now()) AS active_assignments`,
      ),
      db.query<{ expected: number; confirmed: number }>(
        `WITH ${ELIGIBLE_PAIRS_CTE}
         SELECT count(e.student_id)::int AS expected,
                count(s.id)::int AS confirmed
         FROM assignments a
         LEFT JOIN eligible_pairs e ON e.assignment_id = a.id
         LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id`,
      ),
      db.query<{
        id: string;
        title: string;
        due_date: Date;
        pending_count: number;
        eligible_count: number;
      }>(
        `WITH ${ELIGIBLE_PAIRS_CTE}
         SELECT a.id, a.title, a.due_date,
                (count(e.student_id) - count(s.id))::int AS pending_count,
                count(e.student_id)::int AS eligible_count
         FROM assignments a
         LEFT JOIN eligible_pairs e ON e.assignment_id = a.id
         LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id
         WHERE a.due_date > now() AND a.due_date <= now() + interval '48 hours'
         GROUP BY a.id
         ORDER BY a.due_date ASC, a.id ASC`,
      ),
      db.query<{
        id: string;
        name: string;
        member_count: number;
        pending_count: number;
        overdue_pending_count: number;
      }>(
        `WITH attention_assignments AS (
           SELECT a.id, a.due_date, a.target_type
           FROM assignments a
           WHERE a.due_date <= now() + interval '48 hours'
         ),
         attention_pairs AS (
           SELECT gm.group_id, gm.student_id, aa.id AS assignment_id, aa.due_date
           FROM attention_assignments aa
           JOIN groups g ON
             aa.target_type = 'all'
             OR EXISTS (
               SELECT 1 FROM assignment_groups ag
               WHERE ag.assignment_id = aa.id AND ag.group_id = g.id
             )
           JOIN group_members gm ON gm.group_id = g.id
         )
         SELECT g.id, g.name,
                (SELECT count(*)::int FROM group_members m WHERE m.group_id = g.id) AS member_count,
                count(p.student_id) FILTER (WHERE s.id IS NULL)::int AS pending_count,
                count(p.student_id) FILTER (
                  WHERE s.id IS NULL AND p.due_date <= now()
                )::int AS overdue_pending_count
         FROM attention_pairs p
         JOIN groups g ON g.id = p.group_id
         LEFT JOIN submissions s
           ON s.assignment_id = p.assignment_id AND s.student_id = p.student_id
         GROUP BY g.id
         HAVING count(p.student_id) FILTER (WHERE s.id IS NULL) > 0
         ORDER BY overdue_pending_count DESC, pending_count DESC, lower(g.name) ASC, g.id ASC
         LIMIT 5`,
      ),
      db.query<{
        submission_id: string;
        student_name: string;
        assignment_id: string;
        assignment_title: string;
        confirmed_at: Date;
        is_late: boolean;
      }>(
        `SELECT s.id AS submission_id, u.full_name AS student_name,
                a.id AS assignment_id, a.title AS assignment_title,
                s.confirmed_at, (s.confirmed_at > a.due_date) AS is_late
         FROM submissions s
         JOIN users u ON u.id = s.student_id
         JOIN assignments a ON a.id = s.assignment_id
         ORDER BY s.confirmed_at DESC, s.id DESC
         LIMIT 6`,
      ),
    ]);

  const counts = countsResult.rows[0]!;
  const completion = completionResult.rows[0]!;

  return {
    counts: {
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
      dueDate: row.due_date.toISOString(),
      pendingCount: row.pending_count,
      eligibleCount: row.eligible_count,
    })),
    attentionGroups: attentionResult.rows.map((row) => ({
      id: row.id,
      name: row.name,
      memberCount: row.member_count,
      pendingCount: row.pending_count,
      overduePendingCount: row.overdue_pending_count,
    })),
    recentConfirmations: recentResult.rows.map((row) => ({
      submissionId: row.submission_id,
      studentName: row.student_name,
      assignmentId: row.assignment_id,
      assignmentTitle: row.assignment_title,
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
}

export interface AdminGroupListItem {
  id: string;
  name: string;
  ownerName: string;
  memberCount: number;
  createdAt: string;
  targetedAssignmentCount: number;
  expectedConfirmations: number;
  confirmedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  members: AdminGroupMember[];
}

export async function listAdminGroups(db: Queryable): Promise<AdminGroupListItem[]> {
  const [result, membersResult] = await Promise.all([
    db.query<{
      id: string;
      name: string;
      owner_name: string;
      member_count: number;
      created_at: Date;
      targeted_assignment_count: number;
      expected_confirmations: number;
      confirmed_count: number;
      pending_count: number;
      overdue_pending_count: number;
    }>(
      `WITH ${ELIGIBLE_PAIRS_CTE}
       SELECT g.id, g.name, owner.full_name AS owner_name, g.created_at,
              (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
              (SELECT count(*)::int FROM assignment_groups ag WHERE ag.group_id = g.id)
                AS targeted_assignment_count,
              count(e.assignment_id)::int AS expected_confirmations,
              count(s.id)::int AS confirmed_count,
              count(e.assignment_id) FILTER (WHERE s.id IS NULL)::int AS pending_count,
              count(e.assignment_id) FILTER (
                WHERE s.id IS NULL AND a.due_date <= now()
              )::int AS overdue_pending_count
       FROM groups g
       JOIN users owner ON owner.id = g.owner_id
       LEFT JOIN group_members gm ON gm.group_id = g.id
       LEFT JOIN eligible_pairs e ON e.student_id = gm.student_id
       LEFT JOIN assignments a ON a.id = e.assignment_id
       LEFT JOIN submissions s ON s.assignment_id = e.assignment_id AND s.student_id = e.student_id
       GROUP BY g.id, owner.full_name
       ORDER BY lower(g.name) ASC, g.id ASC`,
    ),
    db.query<{
      group_id: string;
      id: string;
      full_name: string;
      email: string;
      student_code: string | null;
    }>(
      `SELECT gm.group_id, u.id, u.full_name, u.email, u.student_code
       FROM group_members gm
       JOIN groups g ON g.id = gm.group_id
       JOIN users u ON u.id = gm.student_id
       ORDER BY gm.group_id, (g.owner_id = u.id) DESC, gm.joined_at ASC, u.full_name ASC, u.id ASC`,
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
    });
    membersByGroup.set(member.group_id, list);
  }

  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    ownerName: row.owner_name,
    memberCount: row.member_count,
    createdAt: row.created_at.toISOString(),
    targetedAssignmentCount: row.targeted_assignment_count,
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
  groupId: string | null;
  groupName: string | null;
  eligibleCount: number;
  confirmedCount: number;
  completionPct: number;
  status: StudentProgressStatus;
}

export interface StudentsPage {
  data: AdminStudentListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/** Escapes LIKE wildcards so a search for "100%" or "a_b" matches literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export async function listAdminStudents(
  db: Queryable,
  query: StudentsQuery,
): Promise<StudentsPage> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (query.search !== undefined) {
    values.push(`%${escapeLike(query.search)}%`);
    const placeholder = `$${values.length}`;
    conditions.push(
      `(full_name ILIKE ${placeholder} ESCAPE '\\' OR email ILIKE ${placeholder} ESCAPE '\\' OR coalesce(student_code, '') ILIKE ${placeholder} ESCAPE '\\')`,
    );
  }
  if (query.groupId !== undefined) {
    if (query.groupId === 'none') {
      conditions.push('group_id IS NULL');
    } else {
      values.push(query.groupId);
      conditions.push(`group_id = $${values.length}`);
    }
  }
  if (query.status !== undefined) {
    values.push(query.status);
    conditions.push(`status = $${values.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const cte = `WITH ${ELIGIBLE_PAIRS_CTE},
     student_stats AS (
       SELECT u.id, u.full_name, u.student_code, u.email,
              gm.group_id, g.name AS group_name,
              count(e.assignment_id)::int AS eligible_count,
              count(s.id)::int AS confirmed_count
       FROM users u
       LEFT JOIN group_members gm ON gm.student_id = u.id
       LEFT JOIN groups g ON g.id = gm.group_id
       LEFT JOIN eligible_pairs e ON e.student_id = u.id
       LEFT JOIN submissions s ON s.assignment_id = e.assignment_id AND s.student_id = u.id
       WHERE u.role = 'student'
       GROUP BY u.id, gm.group_id, g.name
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

  // The count runs separately so a page past the end still reports the real total.
  const countValues = [...values];
  const pageValues = [...values, query.limit, (query.page - 1) * query.limit];
  const limitPlaceholder = `$${values.length + 1}`;
  const offsetPlaceholder = `$${values.length + 2}`;

  const [result, countResult] = await Promise.all([
    db.query<{
      id: string;
      full_name: string;
      student_code: string | null;
      email: string;
      group_id: string | null;
      group_name: string | null;
      eligible_count: number;
      confirmed_count: number;
      status: StudentProgressStatus;
    }>(
      `${cte}
       SELECT *
       FROM classified
       ${where}
       ORDER BY full_name ASC, id ASC
       LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
      pageValues,
    ),
    db.query<{ total: number }>(
      `${cte} SELECT count(*)::int AS total FROM classified ${where}`,
      countValues,
    ),
  ]);

  const total = countResult.rows[0]?.total ?? 0;
  return {
    data: result.rows.map((row) => ({
      id: row.id,
      fullName: row.full_name,
      studentCode: row.student_code,
      email: row.email,
      groupId: row.group_id,
      groupName: row.group_name,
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
    group: { id: string; name: string } | null;
    eligibleCount: number;
    confirmedCount: number;
    completionPct: number;
  };
  assignments: Array<{
    id: string;
    title: string;
    dueDate: string;
    state: AssignmentState;
    targetType: 'all' | 'groups';
    status: StudentAssignmentStatus;
    confirmedAt: string | null;
    timeliness: Timeliness | null;
  }>;
}

export async function getAdminStudentDetail(
  db: Queryable,
  studentId: string,
): Promise<AdminStudentDetail | null> {
  const studentResult = await db.query<{
    id: string;
    full_name: string;
    email: string;
    student_code: string | null;
    created_at: Date;
    group_id: string | null;
    group_name: string | null;
  }>(
    `SELECT u.id, u.full_name, u.email, u.student_code, u.created_at,
            gm.group_id, g.name AS group_name
     FROM users u
     LEFT JOIN group_members gm ON gm.student_id = u.id
     LEFT JOIN groups g ON g.id = gm.group_id
     WHERE u.id = $1 AND u.role = 'student'`,
    [studentId],
  );
  const student = studentResult.rows[0];
  if (!student) return null;

  const assignmentsResult = await db.query<{
    id: string;
    title: string;
    due_date: Date;
    target_type: 'all' | 'groups';
    confirmed_at: Date | null;
    is_closed: boolean;
  }>(
    `SELECT a.id, a.title, a.due_date, a.target_type, s.confirmed_at,
            (a.due_date <= now()) AS is_closed
     FROM assignments a
     LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = $1
     WHERE a.target_type = 'all'
        OR EXISTS (
          SELECT 1 FROM assignment_groups ag
          JOIN group_members gm ON gm.group_id = ag.group_id
          WHERE ag.assignment_id = a.id AND gm.student_id = $1
        )
     ORDER BY a.due_date ASC, a.id ASC`,
    [studentId],
  );

  const assignments: AdminStudentDetail['assignments'] = assignmentsResult.rows.map((row) => ({
    id: row.id,
    title: row.title,
    dueDate: row.due_date.toISOString(),
    state: row.is_closed ? 'closed' : 'active',
    targetType: row.target_type,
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
      group:
        student.group_id && student.group_name
          ? { id: student.group_id, name: student.group_name }
          : null,
      eligibleCount,
      confirmedCount,
      completionPct: completionPct(confirmedCount, eligibleCount),
    },
    assignments,
  };
}
