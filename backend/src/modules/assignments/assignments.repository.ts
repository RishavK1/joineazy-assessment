import { ACKNOWLEDGED_PAIRS_CTE, ACKNOWLEDGEMENT_CTES } from '../../db/eligibility.js';
import type { Queryable } from '../../db/query.js';
import {
  completionPct,
  groupRollStatus,
  isoOrNull,
  studentAssignmentStatus,
  timelinessOf,
  type AssignmentState,
  type GroupRollStatus,
  type StudentAssignmentStatus,
  type Timeliness,
} from '../../lib/progress.js';
import type { SubmissionType } from './assignments.schemas.js';

export interface CourseRef {
  id: string;
  code: string;
  title: string;
}

export interface AssignmentRow {
  id: string;
  course_id: string;
  title: string;
  description: string;
  due_date: Date;
  onedrive_link: string;
  submission_type: SubmissionType;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

const ASSIGNMENT_COLUMNS =
  'id, course_id, title, description, due_date, onedrive_link, submission_type, created_by, created_at, updated_at';

function stateOf(isClosed: boolean): AssignmentState {
  return isClosed ? 'closed' : 'active';
}

export type MySubmissionStatus = 'pending' | 'submitted' | 'submitted_late';

export function studentSummary(
  assignments: Array<{
    myStatus: MySubmissionStatus;
    isOverdue: boolean;
  }>,
): {
  total: number;
  submitted: number;
  submittedLate: number;
  pending: number;
  overdue: number;
} {
  const summary = {
    total: assignments.length,
    submitted: 0,
    submittedLate: 0,
    pending: 0,
    overdue: 0,
  };
  for (const item of assignments) {
    if (item.myStatus === 'submitted') summary.submitted += 1;
    else if (item.myStatus === 'submitted_late') summary.submittedLate += 1;
    else if (item.isOverdue) summary.overdue += 1;
    else summary.pending += 1;
  }
  return summary;
}

/* ------------------------------------------------------------------ */
/* Student views                                                       */
/* ------------------------------------------------------------------ */

export interface StudentAssignmentListItem {
  id: string;
  title: string;
  dueDate: string;
  state: AssignmentState;
  myStatus: MySubmissionStatus;
  confirmedAt: string | null;
  isOverdue: boolean;
  submissionType: SubmissionType;
  course: CourseRef;
  groupProgress: {
    confirmed: number;
    expected: number;
    acknowledged: boolean;
    groupName: string;
  } | null;
}

export interface StudentGroupMemberRoll {
  id: string;
  fullName: string;
  isYou: boolean;
  isLeader: boolean;
  confirmed: boolean;
  confirmedAt: string | null;
  timeliness: Timeliness | null;
}

export interface StudentAssignmentDetail {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  state: AssignmentState;
  submissionType: SubmissionType;
  course: CourseRef & { professorName: string };
  myStatus: MySubmissionStatus;
  confirmedAt: string | null;
  isOverdue: boolean;
  canAcknowledge: boolean;
  acknowledgeBlockedReason: 'leader_only' | 'group_required' | null;
  group: null | {
    id: string;
    name: string;
    leaderId: string;
    leaderName: string;
    isLeader: boolean;
    acknowledged: boolean;
    acknowledgedAt: string | null;
    acknowledgedBy: string | null;
    acknowledgedByName: string | null;
    confirmed: number;
    expected: number;
    members: StudentGroupMemberRoll[];
  };
}

interface StudentListRow {
  id: string;
  title: string;
  due_date: Date;
  submission_type: SubmissionType;
  confirmed_at: Date | null;
  is_closed: boolean;
  course_id: string;
  course_code: string;
  course_title: string;
  group_id: string | null;
  group_name: string | null;
  group_acknowledged: boolean;
  group_expected: number;
}

export async function listStudentAssignmentsForCourse(
  db: Queryable,
  studentId: string,
  courseId: string | null = null,
): Promise<StudentAssignmentListItem[]> {
  const result = await db.query<StudentListRow>(
    `WITH ${ACKNOWLEDGEMENT_CTES}
     SELECT a.id, a.title, a.due_date, a.submission_type, ap.confirmed_at,
            (a.due_date <= now()) AS is_closed,
            c.id AS course_id, c.code AS course_code, c.title AS course_title,
            g.id AS group_id, g.name AS group_name,
            (ga.assignment_id IS NOT NULL) AS group_acknowledged,
            (SELECT count(*)::int FROM group_members gm2 WHERE gm2.group_id = g.id) AS group_expected
     FROM assignments a
     JOIN courses c ON c.id = a.course_id
     JOIN course_enrollments ce ON ce.course_id = a.course_id AND ce.student_id = $1
     LEFT JOIN group_members gm ON gm.course_id = a.course_id AND gm.student_id = $1
     LEFT JOIN groups g ON g.id = gm.group_id
     LEFT JOIN group_acknowledgements ga ON ga.assignment_id = a.id AND ga.group_id = g.id
     LEFT JOIN acknowledged_pairs ap ON ap.assignment_id = a.id AND ap.student_id = $1
     WHERE ($2::uuid IS NULL OR a.course_id = $2)
     ORDER BY a.due_date ASC, a.id ASC`,
    [studentId, courseId],
  );

  return result.rows.map((row) => {
    const myStatus: MySubmissionStatus = row.confirmed_at
      ? row.confirmed_at.getTime() > row.due_date.getTime()
        ? 'submitted_late'
        : 'submitted'
      : 'pending';
    return {
      id: row.id,
      title: row.title,
      dueDate: row.due_date.toISOString(),
      state: stateOf(row.is_closed),
      myStatus,
      confirmedAt: isoOrNull(row.confirmed_at),
      isOverdue: myStatus === 'pending' && row.is_closed,
      submissionType: row.submission_type,
      course: { id: row.course_id, code: row.course_code, title: row.course_title },
      groupProgress:
        row.submission_type === 'group' && row.group_id && row.group_name
          ? {
              confirmed: row.group_acknowledged ? row.group_expected : 0,
              expected: row.group_expected,
              acknowledged: row.group_acknowledged,
              groupName: row.group_name,
            }
          : null,
    };
  });
}

export async function listAssignmentsForStudent(
  db: Queryable,
  studentId: string,
  courseId: string | null = null,
): Promise<{
  assignments: StudentAssignmentListItem[];
  summary: ReturnType<typeof studentSummary>;
}> {
  const assignments = await listStudentAssignmentsForCourse(db, studentId, courseId);
  return { assignments, summary: studentSummary(assignments) };
}

interface StudentDetailRow {
  id: string;
  title: string;
  description: string;
  due_date: Date;
  onedrive_link: string;
  submission_type: SubmissionType;
  course_id: string;
  course_code: string;
  course_title: string;
  professor_name: string;
  confirmed_at: Date | null;
  is_closed: boolean;
  group_id: string | null;
  group_name: string | null;
  leader_id: string | null;
  leader_name: string | null;
  group_acknowledged_at: Date | null;
  acknowledged_by: string | null;
  acknowledged_by_name: string | null;
}

export async function findAssignmentForStudent(
  db: Queryable,
  studentId: string,
  assignmentId: string,
): Promise<StudentAssignmentDetail | null> {
  const result = await db.query<StudentDetailRow>(
    `WITH ${ACKNOWLEDGEMENT_CTES}
     SELECT a.id, a.title, a.description, a.due_date, a.onedrive_link, a.submission_type,
            c.id AS course_id, c.code AS course_code, c.title AS course_title,
            professor.full_name AS professor_name,
            ap.confirmed_at, (a.due_date <= now()) AS is_closed,
            g.id AS group_id, g.name AS group_name, g.leader_id,
            leader.full_name AS leader_name,
            ga.acknowledged_at AS group_acknowledged_at,
            ga.acknowledged_by, acker.full_name AS acknowledged_by_name
     FROM assignments a
     JOIN courses c ON c.id = a.course_id
     JOIN users professor ON professor.id = c.professor_id
     JOIN course_enrollments ce ON ce.course_id = a.course_id AND ce.student_id = $1
     LEFT JOIN group_members gm ON gm.course_id = a.course_id AND gm.student_id = $1
     LEFT JOIN groups g ON g.id = gm.group_id
     LEFT JOIN users leader ON leader.id = g.leader_id
     LEFT JOIN group_acknowledgements ga ON ga.assignment_id = a.id AND ga.group_id = g.id
     LEFT JOIN users acker ON acker.id = ga.acknowledged_by
     LEFT JOIN acknowledged_pairs ap ON ap.assignment_id = a.id AND ap.student_id = $1
     WHERE a.id = $2`,
    [studentId, assignmentId],
  );
  const row = result.rows[0];
  if (!row) return null;

  const myStatus: MySubmissionStatus = row.confirmed_at
    ? row.confirmed_at.getTime() > row.due_date.getTime()
      ? 'submitted_late'
      : 'submitted'
    : 'pending';

  let group: StudentAssignmentDetail['group'] = null;
  if (
    row.submission_type === 'group' &&
    row.group_id &&
    row.group_name &&
    row.leader_id &&
    row.leader_name
  ) {
    const membersResult = await db.query<{
      id: string;
      full_name: string;
      is_leader: boolean;
      confirmed_at: Date | null;
    }>(
      `WITH ${ACKNOWLEDGEMENT_CTES}
       SELECT u.id, u.full_name, (g.leader_id = u.id) AS is_leader, ap.confirmed_at
       FROM group_members gm
       JOIN groups g ON g.id = gm.group_id
       JOIN users u ON u.id = gm.student_id
       LEFT JOIN acknowledged_pairs ap ON ap.assignment_id = $2 AND ap.student_id = u.id
       WHERE gm.group_id = $1
       ORDER BY (g.leader_id = u.id) DESC, gm.joined_at ASC, u.full_name ASC, u.id ASC`,
      [row.group_id, assignmentId],
    );
    const acknowledged = row.group_acknowledged_at !== null;
    const members: StudentGroupMemberRoll[] = membersResult.rows.map((member) => ({
      id: member.id,
      fullName: member.full_name,
      isYou: member.id === studentId,
      isLeader: member.is_leader,
      confirmed: member.confirmed_at !== null,
      confirmedAt: isoOrNull(member.confirmed_at),
      timeliness: timelinessOf(member.confirmed_at, row.due_date),
    }));
    group = {
      id: row.group_id,
      name: row.group_name,
      leaderId: row.leader_id,
      leaderName: row.leader_name,
      isLeader: row.leader_id === studentId,
      acknowledged,
      acknowledgedAt: isoOrNull(row.group_acknowledged_at),
      acknowledgedBy: acknowledged ? row.acknowledged_by : null,
      acknowledgedByName: acknowledged ? row.acknowledged_by_name : null,
      confirmed: acknowledged ? members.length : 0,
      expected: members.length,
      members,
    };
  }

  const isPending = myStatus === 'pending';
  const isGroup = row.submission_type === 'group';
  const canAcknowledge = isPending && (!isGroup || Boolean(group?.isLeader));
  const acknowledgeBlockedReason =
    !isPending || canAcknowledge
      ? null
      : !isGroup
        ? null
        : group
          ? 'leader_only'
          : 'group_required';

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    dueDate: row.due_date.toISOString(),
    onedriveLink: row.onedrive_link,
    state: stateOf(row.is_closed),
    submissionType: row.submission_type,
    course: {
      id: row.course_id,
      code: row.course_code,
      title: row.course_title,
      professorName: row.professor_name,
    },
    myStatus,
    confirmedAt: isoOrNull(row.confirmed_at),
    isOverdue: isPending && row.is_closed,
    canAcknowledge,
    acknowledgeBlockedReason,
    group,
  };
}

/* ------------------------------------------------------------------ */
/* Professor views                                                     */
/* ------------------------------------------------------------------ */

export interface AdminAssignmentListItem {
  id: string;
  title: string;
  dueDate: string;
  state: AssignmentState;
  submissionType: SubmissionType;
  course: CourseRef;
  eligibleCount: number;
  confirmedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  createdAt: string;
}

export async function listAssignmentsForAdmin(
  db: Queryable,
  professorId: string,
  courseId: string | null = null,
): Promise<AdminAssignmentListItem[]> {
  const result = await db.query<{
    id: string;
    title: string;
    due_date: Date;
    submission_type: SubmissionType;
    created_at: Date;
    is_closed: boolean;
    course_id: string;
    course_code: string;
    course_title: string;
    eligible_count: number;
    confirmed_count: number;
  }>(
    `WITH ${ACKNOWLEDGEMENT_CTES}
     SELECT a.id, a.title, a.due_date, a.submission_type, a.created_at,
            (a.due_date <= now()) AS is_closed,
            c.id AS course_id, c.code AS course_code, c.title AS course_title,
            count(e.student_id)::int AS eligible_count,
            count(ap.student_id)::int AS confirmed_count
     FROM assignments a
     JOIN courses c ON c.id = a.course_id AND c.professor_id = $1
     LEFT JOIN eligible_pairs e ON e.assignment_id = a.id
     LEFT JOIN acknowledged_pairs ap ON ap.assignment_id = a.id AND ap.student_id = e.student_id
     WHERE ($2::uuid IS NULL OR a.course_id = $2)
     GROUP BY a.id, c.id
     ORDER BY a.due_date ASC, a.id ASC`,
    [professorId, courseId],
  );

  return result.rows.map((row) => {
    const pending = row.eligible_count - row.confirmed_count;
    return {
      id: row.id,
      title: row.title,
      dueDate: row.due_date.toISOString(),
      state: stateOf(row.is_closed),
      submissionType: row.submission_type,
      course: { id: row.course_id, code: row.course_code, title: row.course_title },
      eligibleCount: row.eligible_count,
      confirmedCount: row.confirmed_count,
      pendingCount: pending,
      overduePendingCount: row.is_closed ? pending : 0,
      completionPct: completionPct(row.confirmed_count, row.eligible_count),
      createdAt: row.created_at.toISOString(),
    };
  });
}

export interface AdminGroupProgressRow {
  groupId: string;
  name: string;
  leaderName: string;
  memberCount: number;
  eligibleCount: number;
  confirmedCount: number;
  completionPct: number;
  status: GroupRollStatus;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
}

export interface AdminStudentProgressRow {
  id: string;
  fullName: string;
  studentCode: string | null;
  email: string;
  groupId: string | null;
  groupName: string | null;
  status: StudentAssignmentStatus;
  confirmedAt: string | null;
  timeliness: Timeliness | null;
}

export interface AdminAssignmentDetail {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  state: AssignmentState;
  submissionType: SubmissionType;
  course: CourseRef;
  createdAt: string;
  updatedAt: string;
  hasAcknowledgements: boolean;
  totalAcknowledgementCount: number;
  summary: {
    eligibleCount: number;
    confirmedCount: number;
    pendingCount: number;
    lateCount: number;
    overduePendingCount: number;
    completionPct: number;
  };
  byGroup: AdminGroupProgressRow[];
  byStudent: AdminStudentProgressRow[];
}

export async function findAssignmentRow(
  db: Queryable,
  assignmentId: string,
): Promise<AssignmentRow | null> {
  const result = await db.query<AssignmentRow>(
    `SELECT ${ASSIGNMENT_COLUMNS} FROM assignments WHERE id = $1`,
    [assignmentId],
  );
  return result.rows[0] ?? null;
}

export async function lockAssignmentRow(
  db: Queryable,
  assignmentId: string,
): Promise<AssignmentRow | null> {
  const result = await db.query<AssignmentRow>(
    `SELECT ${ASSIGNMENT_COLUMNS} FROM assignments WHERE id = $1 FOR UPDATE`,
    [assignmentId],
  );
  return result.rows[0] ?? null;
}

export async function assignmentHasAcknowledgements(
  db: Queryable,
  assignmentId: string,
): Promise<boolean> {
  const result = await db.query<{ count: number }>(
    `WITH ${ACKNOWLEDGED_PAIRS_CTE}
     SELECT count(*)::int AS count FROM acknowledged_pairs WHERE assignment_id = $1`,
    [assignmentId],
  );
  return (result.rows[0]?.count ?? 0) > 0;
}

export async function professorTeachesCourse(
  db: Queryable,
  professorId: string,
  courseId: string,
): Promise<boolean> {
  const result = await db.query<{ ok: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM courses WHERE id = $1 AND professor_id = $2) AS ok',
    [courseId, professorId],
  );
  return result.rows[0]?.ok === true;
}

export async function buildAdminAssignmentDetail(
  db: Queryable,
  assignmentId: string,
  professorId: string,
): Promise<AdminAssignmentDetail | null> {
  const baseResult = await db.query<
    AssignmentRow & {
      is_closed: boolean;
      course_code: string;
      course_title: string;
    }
  >(
    `SELECT ${ASSIGNMENT_COLUMNS.split(', ')
      .map((column) => `a.${column}`)
      .join(', ')},
       c.code AS course_code, c.title AS course_title,
       (a.due_date <= now()) AS is_closed
     FROM assignments a
     JOIN courses c ON c.id = a.course_id
     WHERE a.id = $1 AND c.professor_id = $2`,
    [assignmentId, professorId],
  );
  const base = baseResult.rows[0];
  if (!base) return null;

  const [byStudentResult, groupsResult] = await Promise.all([
    db.query<{
      id: string;
      full_name: string;
      student_code: string | null;
      email: string;
      group_id: string | null;
      group_name: string | null;
      confirmed_at: Date | null;
      due_date: Date;
      is_closed: boolean;
    }>(
      `WITH ${ACKNOWLEDGEMENT_CTES}
       SELECT u.id, u.full_name, u.student_code, u.email,
              gm.group_id, g.name AS group_name,
              ap.confirmed_at, a.due_date, (a.due_date <= now()) AS is_closed
       FROM eligible_pairs e
       JOIN assignments a ON a.id = e.assignment_id AND a.id = $1
       JOIN users u ON u.id = e.student_id
       LEFT JOIN group_members gm ON gm.course_id = a.course_id AND gm.student_id = u.id
       LEFT JOIN groups g ON g.id = gm.group_id
       LEFT JOIN acknowledged_pairs ap ON ap.assignment_id = a.id AND ap.student_id = u.id
       ORDER BY g.name ASC NULLS LAST, u.full_name ASC, u.id ASC`,
      [assignmentId],
    ),
    base.submission_type === 'group'
      ? db.query<{
          id: string;
          name: string;
          leader_name: string;
          member_count: number;
          acknowledged_at: Date | null;
          acknowledged_by_name: string | null;
        }>(
          `SELECT g.id, g.name, leader.full_name AS leader_name,
                  (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
                  ga.acknowledged_at, acker.full_name AS acknowledged_by_name
           FROM groups g
           JOIN users leader ON leader.id = g.leader_id
           LEFT JOIN group_acknowledgements ga ON ga.assignment_id = $1 AND ga.group_id = g.id
           LEFT JOIN users acker ON acker.id = ga.acknowledged_by
           WHERE g.course_id = $2
           ORDER BY lower(g.name) ASC, g.id ASC`,
          [assignmentId, base.course_id],
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const byStudent: AdminStudentProgressRow[] = byStudentResult.rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    studentCode: row.student_code,
    email: row.email,
    groupId: row.group_id,
    groupName: row.group_name,
    status: studentAssignmentStatus(row.confirmed_at, row.due_date, row.is_closed),
    confirmedAt: isoOrNull(row.confirmed_at),
    timeliness: timelinessOf(row.confirmed_at, row.due_date),
  }));

  const byGroup: AdminGroupProgressRow[] = groupsResult.rows.map((group) => {
    const acknowledged = group.acknowledged_at !== null;
    const confirmedCount = acknowledged ? group.member_count : 0;
    return {
      groupId: group.id,
      name: group.name,
      leaderName: group.leader_name,
      memberCount: group.member_count,
      eligibleCount: group.member_count,
      confirmedCount,
      completionPct: completionPct(confirmedCount, group.member_count),
      status: groupRollStatus(confirmedCount, group.member_count),
      acknowledgedAt: isoOrNull(group.acknowledged_at),
      acknowledgedByName: acknowledged ? group.acknowledged_by_name : null,
    };
  });

  const confirmedRows = byStudent.filter((row) => row.confirmedAt !== null);
  const lateCount = confirmedRows.filter((row) => row.timeliness === 'late').length;
  const overduePendingCount = byStudent.filter((row) => row.status === 'overdue').length;
  const eligibleCount = byStudent.length;
  const confirmedCount = confirmedRows.length;

  return {
    id: base.id,
    title: base.title,
    description: base.description,
    dueDate: base.due_date.toISOString(),
    onedriveLink: base.onedrive_link,
    state: stateOf(base.is_closed),
    submissionType: base.submission_type,
    course: { id: base.course_id, code: base.course_code, title: base.course_title },
    createdAt: base.created_at.toISOString(),
    updatedAt: base.updated_at.toISOString(),
    hasAcknowledgements: confirmedCount > 0,
    totalAcknowledgementCount: confirmedCount,
    summary: {
      eligibleCount,
      confirmedCount,
      pendingCount: eligibleCount - confirmedCount,
      lateCount,
      overduePendingCount,
      completionPct: completionPct(confirmedCount, eligibleCount),
    },
    byGroup,
    byStudent,
  };
}

/* ------------------------------------------------------------------ */
/* Writes                                                              */
/* ------------------------------------------------------------------ */

export async function hasMinimumLeadTime(db: Queryable, dueDate: Date): Promise<boolean> {
  const result = await db.query<{ ok: boolean }>(
    `SELECT ($1::timestamptz >= now() + interval '1 minute') AS ok`,
    [dueDate],
  );
  return result.rows[0]?.ok === true;
}

export async function insertAssignment(
  db: Queryable,
  input: {
    courseId: string;
    title: string;
    description: string;
    dueDate: Date;
    onedriveLink: string;
    submissionType: SubmissionType;
    createdBy: string;
  },
): Promise<AssignmentRow> {
  const result = await db.query<AssignmentRow>(
    `INSERT INTO assignments
       (course_id, title, description, due_date, onedrive_link, submission_type, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${ASSIGNMENT_COLUMNS}`,
    [
      input.courseId,
      input.title,
      input.description,
      input.dueDate,
      input.onedriveLink,
      input.submissionType,
      input.createdBy,
    ],
  );
  return result.rows[0]!;
}

export interface AssignmentFieldChanges {
  courseId?: string;
  title?: string;
  description?: string;
  dueDate?: Date;
  onedriveLink?: string;
  submissionType?: SubmissionType;
}

/** Updates only the provided scalar columns; the SET list is built from fixed column names. */
export async function updateAssignmentFields(
  db: Queryable,
  assignmentId: string,
  changes: AssignmentFieldChanges,
): Promise<void> {
  const assignments: string[] = [];
  const values: unknown[] = [];

  const push = (column: string, value: unknown): void => {
    values.push(value);
    assignments.push(`${column} = $${values.length}`);
  };

  if (changes.courseId !== undefined) push('course_id', changes.courseId);
  if (changes.title !== undefined) push('title', changes.title);
  if (changes.description !== undefined) push('description', changes.description);
  if (changes.dueDate !== undefined) push('due_date', changes.dueDate);
  if (changes.onedriveLink !== undefined) push('onedrive_link', changes.onedriveLink);
  if (changes.submissionType !== undefined) push('submission_type', changes.submissionType);

  if (assignments.length === 0) return;

  values.push(assignmentId);
  await db.query(
    `UPDATE assignments SET ${assignments.join(', ')}, updated_at = now() WHERE id = $${values.length}`,
    values,
  );
}

export async function countAcknowledgementsForAssignment(
  db: Queryable,
  assignmentId: string,
): Promise<number> {
  const result = await db.query<{ count: number }>(
    `WITH ${ACKNOWLEDGED_PAIRS_CTE}
     SELECT count(*)::int AS count FROM acknowledged_pairs WHERE assignment_id = $1`,
    [assignmentId],
  );
  return result.rows[0]?.count ?? 0;
}

export async function deleteAssignmentRow(db: Queryable, assignmentId: string): Promise<void> {
  await db.query('DELETE FROM assignments WHERE id = $1', [assignmentId]);
}
