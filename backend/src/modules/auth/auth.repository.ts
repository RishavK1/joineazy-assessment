import type { Pool } from 'pg';
import type { Role } from '../../lib/jwt.js';

export interface UserRow {
  id: string;
  full_name: string;
  email: string;
  student_code: string | null;
  role: Role;
  password_hash: string;
  created_at: Date;
}

export interface UserDto {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  role: Role;
  createdAt: string;
}

type UserDtoRow = Pick<
  UserRow,
  'id' | 'full_name' | 'email' | 'student_code' | 'role' | 'created_at'
>;

export function toUserDto(row: UserDtoRow): UserDto {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    studentCode: row.student_code,
    role: row.role,
    createdAt: row.created_at.toISOString(),
  };
}

const USER_COLUMNS = 'id, full_name, email, student_code, role, password_hash, created_at';

export async function findUserByEmail(pool: Pool, email: string): Promise<UserRow | null> {
  const result = await pool.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [
    email,
  ]);
  return result.rows[0] ?? null;
}

export async function insertStudent(
  pool: Pool,
  input: { fullName: string; email: string; studentCode: string; passwordHash: string },
): Promise<UserRow> {
  const result = await pool.query<UserRow>(
    `INSERT INTO users (full_name, email, student_code, role, password_hash)
     VALUES ($1, $2, $3, 'student', $4)
     RETURNING ${USER_COLUMNS}`,
    [input.fullName, input.email, input.studentCode, input.passwordHash],
  );
  return result.rows[0]!;
}
