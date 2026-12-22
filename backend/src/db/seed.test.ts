import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, testConfig, truncateAll, type TestContext } from '../test/helpers.js';
import { seedDatabase } from './seed.js';

describe('seedDatabase', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(async () => {
    await truncateAll(ctx.pool);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('creates the documented demo dataset and can be run twice', async () => {
    const first = await seedDatabase(ctx.pool, testConfig());
    const second = await seedDatabase(ctx.pool, testConfig());

    expect(second).toEqual(first);
    expect(first).toEqual({
      adminEmail: 'professor@college.test',
      studentCount: 12,
      groupCount: 3,
      assignmentCount: 5,
      confirmationCount: 26,
    });

    const counts = await ctx.pool.query<{
      admins: number;
      students: number;
      groups: number;
      members: number;
      assignments: number;
      submissions: number;
    }>(
      `SELECT
         (SELECT count(*)::int FROM users WHERE role = 'admin') AS admins,
         (SELECT count(*)::int FROM users WHERE role = 'student') AS students,
         (SELECT count(*)::int FROM groups) AS groups,
         (SELECT count(*)::int FROM group_members) AS members,
         (SELECT count(*)::int FROM assignments) AS assignments,
         (SELECT count(*)::int FROM submissions) AS submissions`,
    );
    expect(counts.rows[0]).toEqual({
      admins: 1,
      students: 12,
      groups: 3,
      members: 9,
      assignments: 5,
      submissions: 26,
    });

    const ungrouped = await ctx.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM users u
       WHERE u.role = 'student'
         AND NOT EXISTS (SELECT 1 FROM group_members gm WHERE gm.student_id = u.id)`,
    );
    expect(ungrouped.rows[0]!.count).toBe(3);
  });

  it('lets the seeded professor and students sign in and returns a plausible overview', async () => {
    await seedDatabase(ctx.pool, testConfig());

    const professorLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'professor@college.test', password: 'DemoProf!2026' });
    expect(professorLogin.status).toBe(200);
    expect(professorLogin.body.user).toMatchObject({
      fullName: 'Dr. Meera Krishnan',
      role: 'admin',
    });

    const studentLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'aarav.nair@college.test', password: 'DemoStudent!2026' });
    expect(studentLogin.status).toBe(200);
    expect(studentLogin.body.user).toMatchObject({
      fullName: 'Aarav Nair',
      studentCode: '2023UCS1001',
      role: 'student',
    });

    const adminToken = professorLogin.body.token as string;
    const studentToken = studentLogin.body.token as string;

    const overview = await request(ctx.app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.counts).toEqual({
      students: 12,
      groups: 3,
      assignments: 5,
      activeAssignments: 3,
    });
    expect(overview.body.completion).toEqual({ confirmed: 26, expected: 49, pct: 53 });
    expect(overview.body.dueSoon.map((item: { title: string }) => item.title)).toEqual([
      'Query performance memo',
    ]);
    expect(overview.body.attentionGroups.map((g: { name: string }) => g.name)).toEqual([
      'Atlas',
      'Bravo',
      'Charlie',
    ]);
    expect(overview.body.recentConfirmations).toHaveLength(6);

    const studentAssignments = await request(ctx.app)
      .get('/api/v1/assignments')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentAssignments.status).toBe(200);
    expect(studentAssignments.body.assignments).toHaveLength(5);
    expect(studentAssignments.body.hiddenCount).toBe(0);
    expect(
      studentAssignments.body.assignments.map(
        (item: { title: string; myStatus: string; state: string }) => [
          item.title,
          item.myStatus,
          item.state,
        ],
      ),
    ).toEqual([
      ['ER diagram and schema report', 'submitted', 'closed'],
      ['Normalisation worksheet', 'submitted', 'closed'],
      ['Query performance memo', 'submitted', 'active'],
      ['Transaction and isolation essay', 'submitted', 'active'],
      ['Final project proposal', 'pending', 'active'],
    ]);

    const groups = await request(ctx.app)
      .get('/api/v1/admin/groups')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(groups.body.groups.map((g: { name: string }) => g.name)).toEqual([
      'Atlas',
      'Bravo',
      'Charlie',
    ]);

    const notStarted = await request(ctx.app)
      .get('/api/v1/admin/students?status=not_started')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(
      notStarted.body.data.map((row: { fullName: string; eligibleCount: number }) => [
        row.fullName,
        row.eligibleCount,
      ]),
    ).toEqual([
      ['Diya Singh', 5],
      ['Kabir Malhotra', 3],
    ]);
  });
});
