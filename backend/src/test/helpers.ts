import type { Express } from 'express';
import type { Pool } from 'pg';
import { createApp } from '../app.js';
import { loadConfig, type AppConfig } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { signToken } from '../lib/jwt.js';
import { hashPassword } from '../lib/password.js';
import { loadTestEnv, testDatabaseSsl, testDatabaseUrl } from './env.js';

let cachedBase: AppConfig | null = null;

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  loadTestEnv();
  if (!cachedBase) {
    cachedBase = loadConfig({
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl(),
      DATABASE_SSL: String(testDatabaseSsl()),
      JWT_SECRET: process.env.JWT_SECRET,
      BCRYPT_ROUNDS: '4',
      RATE_LIMIT_DISABLED: 'true',
      LOG_REQUESTS: 'false',
    });
  }
  return { ...cachedBase, ...overrides };
}

export interface TestContext {
  app: Express;
  pool: Pool;
  config: AppConfig;
  close: () => Promise<void>;
}

export function createTestContext(overrides: Partial<AppConfig> = {}): TestContext {
  const config = testConfig(overrides);
  const pool = createPool(config);
  const app = createApp({ pool, config });
  return {
    app,
    pool,
    config,
    close: async () => {
      await pool.end();
    },
  };
}

export async function truncateAll(pool: Pool): Promise<void> {
  await pool.query(
    `TRUNCATE TABLE group_acknowledgements, submissions, assignments, group_members, groups,
       course_enrollments, courses, users RESTART IDENTITY CASCADE`,
  );
}

let sequence = 0;

export function nextSequence(): number {
  sequence += 1;
  return sequence;
}

export interface TestUser {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  password: string;
  role: 'student' | 'professor';
  token: string;
}

export async function createStudent(
  pool: Pool,
  overrides: Partial<{
    fullName: string;
    email: string;
    studentCode: string;
    password: string;
  }> = {},
): Promise<TestUser> {
  const n = nextSequence();
  const password = overrides.password ?? 'Password123';
  const email = overrides.email ?? `student${n}@college.test`;
  const studentCode = overrides.studentCode ?? `2023UCS${1000 + n}`;
  const fullName = overrides.fullName ?? `Student ${String(n).padStart(2, '0')}`;
  const passwordHash = await hashPassword(password, 4);
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (full_name, email, student_code, role, password_hash)
     VALUES ($1, $2, $3, 'student', $4) RETURNING id`,
    [fullName, email, studentCode, passwordHash],
  );
  const id = result.rows[0]!.id;
  return {
    id,
    fullName,
    email,
    studentCode,
    password,
    role: 'student',
    token: signToken({ id, role: 'student' }, testConfig()),
  };
}

export async function createProfessor(
  pool: Pool,
  overrides: Partial<{ fullName: string; email: string; password: string }> = {},
): Promise<TestUser> {
  const n = nextSequence();
  const password = overrides.password ?? 'Password123';
  const email = overrides.email ?? `professor${n}@college.test`;
  const fullName = overrides.fullName ?? `Professor ${n}`;
  const passwordHash = await hashPassword(password, 4);
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (full_name, email, student_code, role, password_hash)
     VALUES ($1, $2, NULL, 'professor', $3) RETURNING id`,
    [fullName, email, passwordHash],
  );
  const id = result.rows[0]!.id;
  return {
    id,
    fullName,
    email,
    studentCode: null,
    password,
    role: 'professor',
    token: signToken({ id, role: 'professor' }, testConfig()),
  };
}

export interface TestCourse {
  id: string;
  code: string;
  title: string;
}

export async function createCourse(
  pool: Pool,
  professorId: string,
  overrides: Partial<{ code: string; title: string; description: string }> = {},
): Promise<TestCourse> {
  const n = nextSequence();
  const code = overrides.code ?? `CS${300 + n}`;
  const title = overrides.title ?? `Course ${n}`;
  const result = await pool.query<TestCourse>(
    `INSERT INTO courses (code, title, description, professor_id)
     VALUES ($1, $2, $3, $4) RETURNING id, code, title`,
    [code, title, overrides.description ?? 'Course description', professorId],
  );
  return result.rows[0]!;
}

export async function enrollStudent(
  pool: Pool,
  courseId: string,
  studentId: string,
): Promise<void> {
  await pool.query(
    'INSERT INTO course_enrollments (course_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [courseId, studentId],
  );
}

export interface TestGroup {
  id: string;
  name: string;
  leaderId: string;
  courseId: string;
}

export async function createGroupRow(
  pool: Pool,
  courseId: string,
  leader: { id: string },
  members: Array<{ id: string }> = [],
  name?: string,
): Promise<TestGroup> {
  const n = nextSequence();
  const groupName = name ?? `Group ${n}`;
  const result = await pool.query<{ id: string }>(
    'INSERT INTO groups (course_id, name, leader_id) VALUES ($1, $2, $3) RETURNING id',
    [courseId, groupName, leader.id],
  );
  const id = result.rows[0]!.id;
  await pool.query(
    'INSERT INTO group_members (group_id, course_id, student_id) VALUES ($1, $2, $3)',
    [id, courseId, leader.id],
  );
  for (const member of members) {
    if (member.id === leader.id) continue;
    await pool.query(
      'INSERT INTO group_members (group_id, course_id, student_id) VALUES ($1, $2, $3)',
      [id, courseId, member.id],
    );
  }
  return { id, name: groupName, leaderId: leader.id, courseId };
}

export interface TestAssignmentInput {
  courseId: string;
  createdBy: string;
  title?: string;
  description?: string;
  dueDate?: Date;
  onedriveLink?: string;
  submissionType?: 'individual' | 'group';
}

export interface TestAssignment {
  id: string;
  title: string;
  dueDate: Date;
  courseId: string;
}

export async function createAssignmentRow(
  pool: Pool,
  input: TestAssignmentInput,
): Promise<TestAssignment> {
  const n = nextSequence();
  const title = input.title ?? `Assignment ${n}`;
  const dueDate = input.dueDate ?? new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const submissionType = input.submissionType ?? 'individual';
  const result = await pool.query<{ id: string }>(
    `INSERT INTO assignments
       (course_id, title, description, due_date, onedrive_link, submission_type, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      input.courseId,
      title,
      input.description ?? 'Read the brief and upload your work to OneDrive.',
      dueDate,
      input.onedriveLink ?? 'https://1drv.ms/f/s!demo-link',
      submissionType,
      input.createdBy,
    ],
  );
  return { id: result.rows[0]!.id, title, dueDate, courseId: input.courseId };
}

export async function recordSubmission(
  pool: Pool,
  assignmentId: string,
  studentId: string,
  confirmedAt?: Date,
): Promise<void> {
  await pool.query(
    'INSERT INTO submissions (assignment_id, student_id, confirmed_at) VALUES ($1, $2, COALESCE($3, now()))',
    [assignmentId, studentId, confirmedAt ?? null],
  );
}

export async function recordGroupAcknowledgement(
  pool: Pool,
  input: {
    assignmentId: string;
    groupId: string;
    courseId: string;
    acknowledgedBy: string;
    acknowledgedAt?: Date;
  },
): Promise<void> {
  await pool.query(
    `INSERT INTO group_acknowledgements
       (assignment_id, group_id, course_id, acknowledged_by, acknowledged_at)
     VALUES ($1, $2, $3, $4, COALESCE($5, now()))`,
    [
      input.assignmentId,
      input.groupId,
      input.courseId,
      input.acknowledgedBy,
      input.acknowledgedAt ?? null,
    ],
  );
}

export function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}
