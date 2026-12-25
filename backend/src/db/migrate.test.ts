import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testConfig } from '../test/helpers.js';
import { runMigrations } from './migrate.js';
import { createPool } from './pool.js';

describe('runMigrations', () => {
  let pool: Pool;

  beforeAll(() => {
    pool = createPool(testConfig());
  });

  afterAll(async () => {
    await pool.end();
  });

  it('applies every migration to an empty schema and is idempotent', async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');

    const first = await runMigrations(pool, { log: () => undefined });
    expect(first).toEqual(['0001_init', '0002_course_workflow']);

    const second = await runMigrations(pool, { log: () => undefined });
    expect(second).toEqual([]);

    const tables = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`,
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      'assignments',
      'course_enrollments',
      'courses',
      'group_acknowledgements',
      'group_members',
      'groups',
      'schema_migrations',
      'submissions',
      'users',
    ]);

    const applied = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM schema_migrations',
    );
    expect(applied.rows[0]!.count).toBe(2);
  });

  it('migrates an existing admin to professor and enforces the new constraints', async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const files = ['0001_init'];
    // Apply only 0001 by running the SQL directly, then insert a legacy admin.
    const { readFile } = await import('node:fs/promises');
    const path = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
    await pool.query(
      `CREATE TABLE schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`,
    );
    await pool.query(await readFile(path.join(dir, `${files[0]}.sql`), 'utf8'));
    await pool.query("INSERT INTO schema_migrations (version) VALUES ('0001_init')");
    await pool.query(
      `INSERT INTO users (full_name, email, student_code, role, password_hash)
       VALUES ('Legacy Admin', 'legacy@college.test', NULL, 'admin', 'hash')`,
    );

    const applied = await runMigrations(pool, { log: () => undefined });
    expect(applied).toEqual(['0002_course_workflow']);

    const legacy = await pool.query<{ role: string }>(
      "SELECT role FROM users WHERE email = 'legacy@college.test'",
    );
    expect(legacy.rows[0]!.role).toBe('professor');

    const insertUser = (email: string, role: string, studentCode: string | null) =>
      pool.query(
        `INSERT INTO users (full_name, email, student_code, role, password_hash)
         VALUES ('Test User', $1, $2, $3, 'hash')`,
        [email, studentCode, role],
      );

    await insertUser('student@college.test', 'student', '2023UCS9999');
    await insertUser('prof@college.test', 'professor', null);
    await expect(insertUser('role@college.test', 'admin', null)).rejects.toMatchObject({
      code: '23514',
      constraint: 'users_role_check',
    });
    await expect(
      insertUser('student@college.test', 'student', '2023UCS9998'),
    ).rejects.toMatchObject({
      code: '23505',
      constraint: 'users_email_key',
    });
    await expect(insertUser('nocode@college.test', 'student', null)).rejects.toMatchObject({
      code: '23514',
      constraint: 'users_student_code_required',
    });
  });
});
