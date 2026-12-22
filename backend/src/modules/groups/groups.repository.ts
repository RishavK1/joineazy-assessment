import type { Queryable } from '../../db/query.js';

export interface GroupRow {
  id: string;
  name: string;
  owner_id: string;
  created_at: Date;
}

export interface GroupMemberDto {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  isOwner: boolean;
  joinedAt: string;
}

export interface GroupDto {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
  targetedAssignmentCount: number;
  confirmedOnTargetedCount: number;
  members: GroupMemberDto[];
}

export interface AddedMemberDto {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  joinedAt: string;
}

export interface GroupConsequences {
  targetedAssignmentCount: number;
  confirmedOnTargetedCount: number;
}

const GROUP_COLUMNS = 'id, name, owner_id, created_at';

/** Locks the group row for the rest of the transaction, serialising membership changes. */
export async function lockGroupRow(db: Queryable, groupId: string): Promise<GroupRow | null> {
  const result = await db.query<GroupRow>(
    `SELECT ${GROUP_COLUMNS} FROM groups WHERE id = $1 FOR UPDATE`,
    [groupId],
  );
  return result.rows[0] ?? null;
}

export async function findGroupById(db: Queryable, groupId: string): Promise<GroupRow | null> {
  const result = await db.query<GroupRow>(`SELECT ${GROUP_COLUMNS} FROM groups WHERE id = $1`, [
    groupId,
  ]);
  return result.rows[0] ?? null;
}

export async function findGroupForStudent(
  db: Queryable,
  studentId: string,
): Promise<GroupRow | null> {
  const result = await db.query<GroupRow>(
    `SELECT g.id, g.name, g.owner_id, g.created_at
     FROM group_members gm
     JOIN groups g ON g.id = gm.group_id
     WHERE gm.student_id = $1`,
    [studentId],
  );
  return result.rows[0] ?? null;
}

export async function findMembership(
  db: Queryable,
  studentId: string,
): Promise<{ groupId: string; joinedAt: Date } | null> {
  const result = await db.query<{ group_id: string; joined_at: Date }>(
    'SELECT group_id, joined_at FROM group_members WHERE student_id = $1',
    [studentId],
  );
  const row = result.rows[0];
  return row ? { groupId: row.group_id, joinedAt: row.joined_at } : null;
}

/** Locks the student row so two concurrent "create group" requests serialise. */
export async function lockStudentRow(db: Queryable, studentId: string): Promise<void> {
  await db.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [studentId]);
}

export async function insertGroup(
  db: Queryable,
  input: { name: string; ownerId: string },
): Promise<GroupRow> {
  const result = await db.query<GroupRow>(
    `INSERT INTO groups (name, owner_id) VALUES ($1, $2) RETURNING ${GROUP_COLUMNS}`,
    [input.name, input.ownerId],
  );
  return result.rows[0]!;
}

export async function updateGroupName(
  db: Queryable,
  groupId: string,
  name: string,
): Promise<GroupRow | null> {
  const result = await db.query<GroupRow>(
    `UPDATE groups SET name = $1, updated_at = now() WHERE id = $2 RETURNING ${GROUP_COLUMNS}`,
    [name, groupId],
  );
  return result.rows[0] ?? null;
}

export async function insertMember(
  db: Queryable,
  groupId: string,
  studentId: string,
): Promise<Date> {
  const result = await db.query<{ joined_at: Date }>(
    'INSERT INTO group_members (group_id, student_id) VALUES ($1, $2) RETURNING joined_at',
    [groupId, studentId],
  );
  return result.rows[0]!.joined_at;
}

export async function deleteMember(
  db: Queryable,
  groupId: string,
  studentId: string,
): Promise<boolean> {
  const result = await db.query(
    'DELETE FROM group_members WHERE group_id = $1 AND student_id = $2',
    [groupId, studentId],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function deleteGroupRow(db: Queryable, groupId: string): Promise<void> {
  await db.query('DELETE FROM groups WHERE id = $1', [groupId]);
}

export async function transferOwnership(
  db: Queryable,
  groupId: string,
  newOwnerId: string,
): Promise<void> {
  await db.query('UPDATE groups SET owner_id = $1, updated_at = now() WHERE id = $2', [
    newOwnerId,
    groupId,
  ]);
}

/** The longest-standing remaining member becomes the next owner. */
export async function findNextOwnerId(
  db: Queryable,
  groupId: string,
  excludingStudentId: string,
): Promise<string | null> {
  const result = await db.query<{ student_id: string }>(
    `SELECT student_id FROM group_members
     WHERE group_id = $1 AND student_id <> $2
     ORDER BY joined_at ASC, student_id ASC
     LIMIT 1`,
    [groupId, excludingStudentId],
  );
  return result.rows[0]?.student_id ?? null;
}

export async function listGroupMembers(db: Queryable, groupId: string): Promise<GroupMemberDto[]> {
  const result = await db.query<{
    id: string;
    full_name: string;
    email: string;
    student_code: string | null;
    joined_at: Date;
    is_owner: boolean;
  }>(
    `SELECT u.id, u.full_name, u.email, u.student_code, gm.joined_at, (g.owner_id = u.id) AS is_owner
     FROM group_members gm
     JOIN users u ON u.id = gm.student_id
     JOIN groups g ON g.id = gm.group_id
     WHERE gm.group_id = $1
     ORDER BY (g.owner_id = u.id) DESC, gm.joined_at ASC, u.full_name ASC, u.id ASC`,
    [groupId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    studentCode: row.student_code,
    isOwner: row.is_owner,
    joinedAt: row.joined_at.toISOString(),
  }));
}

/**
 * Counts what a group delete or last-member leave would release:
 * assignments that specifically target this group, and confirmations that are
 * currently counted for this group on those targeted assignments.
 */
export async function countGroupConsequences(
  db: Queryable,
  groupId: string,
): Promise<GroupConsequences> {
  const result = await db.query<{
    targeted_assignment_count: number;
    confirmed_on_targeted_count: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM assignment_groups ag WHERE ag.group_id = $1) AS targeted_assignment_count,
       (SELECT count(*)::int
          FROM submissions s
          JOIN assignment_groups ag ON ag.assignment_id = s.assignment_id AND ag.group_id = $1
          JOIN group_members gm ON gm.group_id = $1 AND gm.student_id = s.student_id
       ) AS confirmed_on_targeted_count`,
    [groupId],
  );
  const row = result.rows[0]!;
  return {
    targetedAssignmentCount: row.targeted_assignment_count,
    confirmedOnTargetedCount: row.confirmed_on_targeted_count,
  };
}

export async function findStudentByIdentifier(
  db: Queryable,
  identifier: string,
): Promise<{ id: string; full_name: string; email: string; student_code: string | null } | null> {
  const isEmail = identifier.includes('@');
  const result = await db.query<{
    id: string;
    full_name: string;
    email: string;
    student_code: string | null;
  }>(
    isEmail
      ? `SELECT id, full_name, email, student_code FROM users
         WHERE role = 'student' AND email = $1`
      : `SELECT id, full_name, email, student_code FROM users
         WHERE role = 'student' AND student_code = $1`,
    [isEmail ? identifier.toLowerCase() : identifier.toUpperCase()],
  );
  return result.rows[0] ?? null;
}

export async function buildGroupDto(db: Queryable, group: GroupRow): Promise<GroupDto> {
  const [members, consequences] = await Promise.all([
    listGroupMembers(db, group.id),
    countGroupConsequences(db, group.id),
  ]);
  return {
    id: group.id,
    name: group.name,
    ownerId: group.owner_id,
    createdAt: group.created_at.toISOString(),
    targetedAssignmentCount: consequences.targetedAssignmentCount,
    confirmedOnTargetedCount: consequences.confirmedOnTargetedCount,
    members,
  };
}
