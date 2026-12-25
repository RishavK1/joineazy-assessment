import type { Queryable } from '../../db/query.js';

export interface GroupRow {
  id: string;
  course_id: string;
  name: string;
  leader_id: string;
  created_at: Date;
}

export interface GroupMemberDto {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  isLeader: boolean;
  joinedAt: string;
}

export interface GroupDto {
  id: string;
  name: string;
  courseId: string;
  course: { id: string; code: string; title: string };
  leaderId: string;
  leaderName: string;
  createdAt: string;
  members: GroupMemberDto[];
}

export interface AddedMemberDto {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  joinedAt: string;
}

const GROUP_COLUMNS = 'id, course_id, name, leader_id, created_at';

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

export async function listGroupsForStudent(
  db: Queryable,
  studentId: string,
  courseId: string | null = null,
): Promise<GroupRow[]> {
  const result = await db.query<GroupRow>(
    `SELECT g.id, g.course_id, g.name, g.leader_id, g.created_at
     FROM group_members gm
     JOIN groups g ON g.id = gm.group_id
     WHERE gm.student_id = $1
       AND ($2::uuid IS NULL OR g.course_id = $2)
     ORDER BY g.created_at ASC, g.id ASC`,
    [studentId, courseId],
  );
  return result.rows;
}

export async function findMembership(
  db: Queryable,
  studentId: string,
  courseId: string,
): Promise<{ groupId: string; joinedAt: Date } | null> {
  const result = await db.query<{ group_id: string; joined_at: Date }>(
    'SELECT group_id, joined_at FROM group_members WHERE course_id = $1 AND student_id = $2',
    [courseId, studentId],
  );
  const row = result.rows[0];
  return row ? { groupId: row.group_id, joinedAt: row.joined_at } : null;
}

export async function lockStudentRow(db: Queryable, studentId: string): Promise<void> {
  await db.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [studentId]);
}

export async function insertGroup(
  db: Queryable,
  input: { courseId: string; name: string; leaderId: string },
): Promise<GroupRow> {
  const result = await db.query<GroupRow>(
    `INSERT INTO groups (course_id, name, leader_id)
     VALUES ($1, $2, $3) RETURNING ${GROUP_COLUMNS}`,
    [input.courseId, input.name, input.leaderId],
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
  courseId: string,
  studentId: string,
): Promise<Date> {
  const result = await db.query<{ joined_at: Date }>(
    `INSERT INTO group_members (group_id, course_id, student_id)
     VALUES ($1, $2, $3) RETURNING joined_at`,
    [groupId, courseId, studentId],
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

export async function transferLeadership(
  db: Queryable,
  groupId: string,
  newLeaderId: string,
): Promise<void> {
  await db.query('UPDATE groups SET leader_id = $1, updated_at = now() WHERE id = $2', [
    newLeaderId,
    groupId,
  ]);
}

/** The longest-standing remaining member becomes the next leader. */
export async function findNextLeaderId(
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
    is_leader: boolean;
  }>(
    `SELECT u.id, u.full_name, u.email, u.student_code, gm.joined_at, (g.leader_id = u.id) AS is_leader
     FROM group_members gm
     JOIN users u ON u.id = gm.student_id
     JOIN groups g ON g.id = gm.group_id
     WHERE gm.group_id = $1
     ORDER BY (g.leader_id = u.id) DESC, gm.joined_at ASC, u.full_name ASC, u.id ASC`,
    [groupId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    studentCode: row.student_code,
    isLeader: row.is_leader,
    joinedAt: row.joined_at.toISOString(),
  }));
}

export interface StudentLookup {
  id: string;
  full_name: string;
  email: string;
  student_code: string | null;
}

export async function findStudentByIdentifier(
  db: Queryable,
  identifier: string,
): Promise<StudentLookup | null> {
  const isEmail = identifier.includes('@');
  const result = await db.query<StudentLookup>(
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
  const [courseResult, members, leaderResult] = await Promise.all([
    db.query<{ id: string; code: string; title: string }>(
      'SELECT id, code, title FROM courses WHERE id = $1',
      [group.course_id],
    ),
    listGroupMembers(db, group.id),
    db.query<{ full_name: string }>('SELECT full_name FROM users WHERE id = $1', [group.leader_id]),
  ]);
  const course = courseResult.rows[0]!;
  return {
    id: group.id,
    name: group.name,
    courseId: group.course_id,
    course,
    leaderId: group.leader_id,
    leaderName: leaderResult.rows[0]?.full_name ?? '',
    createdAt: group.created_at.toISOString(),
    members,
  };
}
