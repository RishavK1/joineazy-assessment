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
    expect(first).toEqual(['0001_init']);

    const second = await runMigrations(pool, { log: () => undefined });
    expect(second).toEqual([]);

    const tables = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`,
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      'assignment_groups',
      'assignments',
      'group_members',
      'groups',
      'schema_migrations',
      'submissions',
      'users',
    ]);

    const applied = await pool.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM schema_migrations',
    );
    expect(applied.rows[0]!.count).toBe(1);
  });

  it('enforces documented constraints in the database itself', async () => {
    await pool.query('TRUNCATE TABLE users CASCADE');
    const insertUser = (email: string, role: string, studentCode: string | null) =>
      pool.query(
        `INSERT INTO users (full_name, email, student_code, role, password_hash)
         VALUES ('Test User', $1, $2, $3, 'hash')`,
        [email, studentCode, role],
      );

    await insertUser('constraints@college.test', 'student', '2023UCS9999');

    await expect(
      insertUser('constraints@college.test', 'student', '2023UCS9998'),
    ).rejects.toMatchObject({ code: '23505', constraint: 'users_email_key' });
    await expect(insertUser('other@college.test', 'student', '2023UCS9999')).rejects.toMatchObject({
      code: '23505',
      constraint: 'users_student_code_key',
    });
    await expect(insertUser('role@college.test', 'superuser', null)).rejects.toMatchObject({
      code: '23514',
      constraint: 'users_role_check',
    });
    await expect(insertUser('nos-code@college.test', 'student', null)).rejects.toMatchObject({
      code: '23514',
      constraint: 'users_student_code_required',
    });
    await insertUser('admin-ok@college.test', 'admin', null);
  });
});
