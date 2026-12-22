import { ELIGIBLE_PAIRS_CTE } from '../../db/eligibility.js';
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

export type TargetType = 'all' | 'groups';

export interface AssignmentRow {
  id: string;
  title: string;
  description: string;
  due_date: Date;
  onedrive_link: string;
  target_type: TargetType;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

const ASSIGNMENT_COLUMNS =
  'id, title, description, due_date, onedrive_link, target_type, created_by, created_at, updated_at';

function stateOf(isClosed: boolean): AssignmentState {
  return isClosed ? 'closed' : 'active';
}

/* ------------------------------------------------------------------ */
/* Student views                                                       */
/* ------------------------------------------------------------------ */

export interface StudentAssignmentListItem {
  id: string;
  title: string;
  dueDate: string;
  state: AssignmentState;
  myStatus: 'pending' | 'submitted' | 'submitted_late';
  confirmedAt: string | null;
  isOverdue: boolean;
  targetType: TargetType;
  groupProgress: { confirmed: number; expected: number } | null;
}

export interface StudentGroupMemberRoll {
  id: string;
  fullName: string;
  isYou: boolean;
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
  targetType: TargetType;
  targetGroupName: string | null;
  myStatus: 'pending' | 'submitted' | 'submitted_late';
  confirmedAt: string | null;
  isOverdue: boolean;
  group: null | {
    id: string;
    name: string;
    confirmed: number;
    expected: number;
    members: StudentGroupMemberRoll[];
  };
}

interface StudentListRow {
  id: string;
  title: string;
  due_date: Date;
  target_type: TargetType;
  confirmed_at: Date | null;
  is_closed: boolean;
}

/**
 * Loads a student's own group (if any) and their group's confirmation counts
 * per assignment. Group progress always aggregates the group's current members.
 */
async function loadGroupContext(
  db: Queryable,
  studentId: string,
): Promise<{
  group: { id: string; name: string } | null;
  expected: number;
  confirmedByAssignment: Map<string, number>;
}> {
  const groupResult = await db.query<{ id: string; name: string }>(
    `SELECT g.id, g.name
     FROM group_members gm JOIN groups g ON g.id = gm.group_id
     WHERE gm.student_id = $1`,
    [studentId],
  );
  const group = groupResult.rows[0] ?? null;
  if (!group) {
    return { group: null, expected: 0, confirmedByAssignment: new Map() };
  }

  const [countResult, confirmedResult] = await Promise.all([
    db.query<{ expected: number }>(
      'SELECT count(*)::int AS expected FROM group_members WHERE group_id = $1',
      [group.id],
    ),
    db.query<{ assignment_id: string; confirmed: number }>(
      `SELECT s.assignment_id, count(*)::int AS confirmed
       FROM submissions s
       JOIN group_members gm ON gm.group_id = $1 AND gm.student_id = s.student_id
       GROUP BY s.assignment_id`,
      [group.id],
    ),
  ]);

  return {
    group,
    expected: countResult.rows[0]?.expected ?? 0,
    confirmedByAssignment: new Map(
      confirmedResult.rows.map((row) => [row.assignment_id, row.confirmed]),
    ),
  };
}

export async function listAssignmentsForStudent(
  db: Queryable,
  studentId: string,
): Promise<{
  assignments: StudentAssignmentListItem[];
  hiddenCount: number;
  summary: {
    total: number;
    submitted: number;
    submittedLate: number;
    pending: number;
    overdue: number;
  };
}> {
  const [listResult, hiddenResult, groupContext] = await Promise.all([
    db.query<StudentListRow>(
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
    ),
    db.query<{ hidden: number }>(
      `SELECT count(*)::int AS hidden
       FROM assignments a
       WHERE NOT (
         a.target_type = 'all'
         OR EXISTS (
           SELECT 1 FROM assignment_groups ag
           JOIN group_members gm ON gm.group_id = ag.group_id
           WHERE ag.assignment_id = a.id AND gm.student_id = $1
         )
       )`,
      [studentId],
    ),
    loadGroupContext(db, studentId),
  ]);

  const assignments: StudentAssignmentListItem[] = listResult.rows.map((row) => {
    const isClosed = row.is_closed;
    const myStatus = row.confirmed_at
      ? row.confirmed_at.getTime() > row.due_date.getTime()
        ? 'submitted_late'
        : 'submitted'
      : 'pending';
    return {
      id: row.id,
      title: row.title,
      dueDate: row.due_date.toISOString(),
      state: stateOf(isClosed),
      myStatus,
      confirmedAt: isoOrNull(row.confirmed_at),
      isOverdue: myStatus === 'pending' && isClosed,
      targetType: row.target_type,
      groupProgress: groupContext.group
        ? {
            confirmed: groupContext.confirmedByAssignment.get(row.id) ?? 0,
            expected: groupContext.expected,
          }
        : null,
    };
  });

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

  return { assignments, hiddenCount: hiddenResult.rows[0]?.hidden ?? 0, summary };
}

interface StudentDetailRow {
  id: string;
  title: string;
  description: string;
  due_date: Date;
  onedrive_link: string;
  target_type: TargetType;
  confirmed_at: Date | null;
  is_closed: boolean;
}

export async function findAssignmentForStudent(
  db: Queryable,
  studentId: string,
  assignmentId: string,
): Promise<StudentAssignmentDetail | null> {
  const result = await db.query<StudentDetailRow>(
    `SELECT a.id, a.title, a.description, a.due_date, a.onedrive_link, a.target_type,
            s.confirmed_at, (a.due_date <= now()) AS is_closed
     FROM assignments a
     LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = $1
     WHERE a.id = $2
       AND (
         a.target_type = 'all'
         OR EXISTS (
           SELECT 1 FROM assignment_groups ag
           JOIN group_members gm ON gm.group_id = ag.group_id
           WHERE ag.assignment_id = a.id AND gm.student_id = $1
         )
       )`,
    [studentId, assignmentId],
  );
  const row = result.rows[0];
  if (!row) return null;

  const myStatus = row.confirmed_at
    ? row.confirmed_at.getTime() > row.due_date.getTime()
      ? 'submitted_late'
      : 'submitted'
    : 'pending';

  const groupContext = await loadGroupContext(db, studentId);
  let group: StudentAssignmentDetail['group'] = null;

  if (groupContext.group) {
    const membersResult = await db.query<{
      id: string;
      full_name: string;
      confirmed_at: Date | null;
    }>(
      `SELECT u.id, u.full_name, s.confirmed_at
       FROM group_members gm
       JOIN groups g ON g.id = gm.group_id
       JOIN users u ON u.id = gm.student_id
       LEFT JOIN submissions s ON s.assignment_id = $2 AND s.student_id = u.id
       WHERE gm.group_id = $1
       ORDER BY (g.owner_id = u.id) DESC, gm.joined_at ASC, u.full_name ASC, u.id ASC`,
      [groupContext.group.id, assignmentId],
    );
    const members: StudentGroupMemberRoll[] = membersResult.rows.map((member) => ({
      id: member.id,
      fullName: member.full_name,
      isYou: member.id === studentId,
      confirmed: member.confirmed_at !== null,
      confirmedAt: isoOrNull(member.confirmed_at),
      timeliness: timelinessOf(member.confirmed_at, row.due_date),
    }));
    group = {
      id: groupContext.group.id,
      name: groupContext.group.name,
      confirmed: groupContext.confirmedByAssignment.get(assignmentId) ?? 0,
      expected: groupContext.expected,
      members,
    };
  }

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    dueDate: row.due_date.toISOString(),
    onedriveLink: row.onedrive_link,
    state: stateOf(row.is_closed),
    targetType: row.target_type,
    targetGroupName: row.target_type === 'groups' ? (groupContext.group?.name ?? null) : null,
    myStatus,
    confirmedAt: isoOrNull(row.confirmed_at),
    isOverdue: myStatus === 'pending' && row.is_closed,
    group,
  };
}

/* ------------------------------------------------------------------ */
/* Admin views                                                         */
/* ------------------------------------------------------------------ */

export interface AdminAssignmentListItem {
  id: string;
  title: string;
  dueDate: string;
  state: AssignmentState;
  targetType: TargetType;
  targetGroupCount: number;
  targetGroupNames: string[];
  eligibleCount: number;
  confirmedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  createdAt: string;
}

export async function listAssignmentsForAdmin(db: Queryable): Promise<AdminAssignmentListItem[]> {
  const result = await db.query<{
    id: string;
    title: string;
    due_date: Date;
    target_type: TargetType;
    created_at: Date;
    is_closed: boolean;
    target_group_count: number;
    target_group_names: string[];
    eligible_count: number;
    confirmed_count: number;
    late_count: number;
  }>(
    `WITH ${ELIGIBLE_PAIRS_CTE}
     SELECT a.id, a.title, a.due_date, a.target_type, a.created_at,
            (a.due_date <= now()) AS is_closed,
            (SELECT count(*)::int FROM assignment_groups ag WHERE ag.assignment_id = a.id) AS target_group_count,
            (SELECT coalesce(array_agg(g.name ORDER BY lower(g.name) ASC, g.id ASC), '{}'::text[])
               FROM assignment_groups ag
               JOIN groups g ON g.id = ag.group_id
              WHERE ag.assignment_id = a.id) AS target_group_names,
            count(e.student_id)::int AS eligible_count,
            count(s.id)::int AS confirmed_count,
            count(s.id) FILTER (WHERE s.confirmed_at > a.due_date)::int AS late_count
     FROM assignments a
     LEFT JOIN eligible_pairs e ON e.assignment_id = a.id
     LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id
     GROUP BY a.id
     ORDER BY a.due_date ASC, a.id ASC`,
  );

  return result.rows.map((row) => {
    const pending = row.eligible_count - row.confirmed_count;
    return {
      id: row.id,
      title: row.title,
      dueDate: row.due_date.toISOString(),
      state: stateOf(row.is_closed),
      targetType: row.target_type,
      targetGroupCount: row.target_group_count,
      targetGroupNames: row.target_group_names,
      eligibleCount: row.eligible_count,
      confirmedCount: row.confirmed_count,
      pendingCount: pending,
      overduePendingCount: row.is_closed ? pending : 0,
      completionPct: completionPct(row.confirmed_count, row.eligible_count),
      createdAt: row.created_at.toISOString(),
    };
  });
}

export interface AdminTargetGroup {
  id: string;
  name: string;
  memberCount: number;
  confirmedCount: number;
}

export interface AdminGroupProgressRow {
  groupId: string;
  name: string;
  memberCount: number;
  eligibleCount: number;
  confirmedCount: number;
  completionPct: number;
  status: GroupRollStatus;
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
  targetType: TargetType;
  createdAt: string;
  updatedAt: string;
  targets: { type: TargetType; groups: AdminTargetGroup[] };
  groupConfirmations: Array<{ groupId: string; confirmedCount: number }>;
  totalConfirmationCount: number;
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

async function listGroupProgressRows(
  db: Queryable,
  assignmentId: string,
  targetType: TargetType,
): Promise<AdminTargetGroup[]> {
  const result = await db.query<{
    id: string;
    name: string;
    member_count: number;
    confirmed_count: number;
  }>(
    `SELECT g.id, g.name,
            (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
            (SELECT count(*)::int
               FROM group_members gm
               JOIN submissions s ON s.assignment_id = $2 AND s.student_id = gm.student_id
               WHERE gm.group_id = g.id) AS confirmed_count
     FROM groups g
     WHERE $1::text = 'all'
        OR EXISTS (
          SELECT 1 FROM assignment_groups ag WHERE ag.assignment_id = $2 AND ag.group_id = g.id
        )
     ORDER BY lower(g.name) ASC, g.id ASC`,
    [targetType, assignmentId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    memberCount: row.member_count,
    confirmedCount: row.confirmed_count,
  }));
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

export async function buildAdminAssignmentDetail(
  db: Queryable,
  assignmentId: string,
): Promise<AdminAssignmentDetail | null> {
  const baseResult = await db.query<
    AssignmentRow & { is_closed: boolean; total_confirmation_count: number }
  >(
    `SELECT ${ASSIGNMENT_COLUMNS.split(', ')
      .map((column) => `a.${column}`)
      .join(', ')},
       (a.due_date <= now()) AS is_closed,
       (SELECT count(*)::int FROM submissions s WHERE s.assignment_id = a.id) AS total_confirmation_count
     FROM assignments a WHERE a.id = $1`,
    [assignmentId],
  );
  const base = baseResult.rows[0];
  if (!base) return null;

  const [targetGroups, byStudentResult] = await Promise.all([
    listGroupProgressRows(db, assignmentId, base.target_type),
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
      `WITH ${ELIGIBLE_PAIRS_CTE}
       SELECT u.id, u.full_name, u.student_code, u.email,
              gm.group_id, g.name AS group_name,
              s.confirmed_at, a.due_date, (a.due_date <= now()) AS is_closed
       FROM eligible_pairs e
       JOIN assignments a ON a.id = e.assignment_id AND a.id = $1
       JOIN users u ON u.id = e.student_id
       LEFT JOIN group_members gm ON gm.student_id = u.id
       LEFT JOIN groups g ON g.id = gm.group_id
       LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = u.id
       ORDER BY g.name ASC NULLS LAST, u.full_name ASC, u.id ASC`,
      [assignmentId],
    ),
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

  const byGroup: AdminGroupProgressRow[] = targetGroups.map((group) => ({
    groupId: group.id,
    name: group.name,
    memberCount: group.memberCount,
    eligibleCount: group.memberCount,
    confirmedCount: group.confirmedCount,
    completionPct: completionPct(group.confirmedCount, group.memberCount),
    status: groupRollStatus(group.confirmedCount, group.memberCount),
  }));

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
    targetType: base.target_type,
    createdAt: base.created_at.toISOString(),
    updatedAt: base.updated_at.toISOString(),
    targets: {
      type: base.target_type,
      groups: base.target_type === 'groups' ? targetGroups : [],
    },
    groupConfirmations: targetGroups
      .filter((group) => group.confirmedCount > 0)
      .map((group) => ({ groupId: group.id, confirmedCount: group.confirmedCount })),
    totalConfirmationCount: base.total_confirmation_count,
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
    title: string;
    description: string;
    dueDate: Date;
    onedriveLink: string;
    targetType: TargetType;
    createdBy: string;
  },
): Promise<AssignmentRow> {
  const result = await db.query<AssignmentRow>(
    `INSERT INTO assignments (title, description, due_date, onedrive_link, target_type, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${ASSIGNMENT_COLUMNS}`,
    [
      input.title,
      input.description,
      input.dueDate,
      input.onedriveLink,
      input.targetType,
      input.createdBy,
    ],
  );
  return result.rows[0]!;
}

export async function findExistingGroupIds(db: Queryable, groupIds: string[]): Promise<string[]> {
  if (groupIds.length === 0) return [];
  const result = await db.query<{ id: string }>(
    'SELECT id FROM groups WHERE id = ANY($1::uuid[])',
    [groupIds],
  );
  return result.rows.map((row) => row.id);
}

export async function listTargetGroupIds(db: Queryable, assignmentId: string): Promise<string[]> {
  const result = await db.query<{ group_id: string }>(
    'SELECT group_id FROM assignment_groups WHERE assignment_id = $1 ORDER BY group_id',
    [assignmentId],
  );
  return result.rows.map((row) => row.group_id);
}

export async function replaceAssignmentTargets(
  db: Queryable,
  assignmentId: string,
  targetType: TargetType,
  groupIds: string[],
): Promise<void> {
  await db.query('DELETE FROM assignment_groups WHERE assignment_id = $1', [assignmentId]);
  if (targetType === 'groups' && groupIds.length > 0) {
    await db.query(
      `INSERT INTO assignment_groups (assignment_id, group_id)
       SELECT $1, unnest($2::uuid[])`,
      [assignmentId, groupIds],
    );
  }
}

export async function listGroupsWithConfirmations(
  db: Queryable,
  assignmentId: string,
  existingTargetType: TargetType,
): Promise<Array<{ groupId: string; name: string; confirmedCount: number }>> {
  const result = await db.query<{ group_id: string; name: string; confirmed_count: number }>(
    `SELECT g.id AS group_id, g.name, count(s.id)::int AS confirmed_count
     FROM groups g
     JOIN group_members gm ON gm.group_id = g.id
     LEFT JOIN submissions s ON s.assignment_id = $1 AND s.student_id = gm.student_id
     WHERE $2::boolean
        OR EXISTS (
          SELECT 1 FROM assignment_groups ag WHERE ag.assignment_id = $1 AND ag.group_id = g.id
        )
     GROUP BY g.id
     HAVING count(s.id) > 0
     ORDER BY lower(g.name) ASC, g.id ASC`,
    [assignmentId, existingTargetType === 'all'],
  );
  return result.rows.map((row) => ({
    groupId: row.group_id,
    name: row.name,
    confirmedCount: row.confirmed_count,
  }));
}

export interface AssignmentFieldChanges {
  title?: string;
  description?: string;
  dueDate?: Date;
  onedriveLink?: string;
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

  if (changes.title !== undefined) push('title', changes.title);
  if (changes.description !== undefined) push('description', changes.description);
  if (changes.dueDate !== undefined) push('due_date', changes.dueDate);
  if (changes.onedriveLink !== undefined) push('onedrive_link', changes.onedriveLink);

  if (assignments.length === 0) return;

  values.push(assignmentId);
  await db.query(
    `UPDATE assignments SET ${assignments.join(', ')}, updated_at = now() WHERE id = $${values.length}`,
    values,
  );
}

export async function setAssignmentTargetType(
  db: Queryable,
  assignmentId: string,
  targetType: TargetType,
): Promise<void> {
  await db.query('UPDATE assignments SET target_type = $1, updated_at = now() WHERE id = $2', [
    targetType,
    assignmentId,
  ]);
}

export async function countConfirmationsForAssignment(
  db: Queryable,
  assignmentId: string,
): Promise<number> {
  const result = await db.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM submissions WHERE assignment_id = $1',
    [assignmentId],
  );
  return result.rows[0]?.count ?? 0;
}

export async function deleteAssignmentRow(db: Queryable, assignmentId: string): Promise<void> {
  await db.query('DELETE FROM assignments WHERE id = $1', [assignmentId]);
}
