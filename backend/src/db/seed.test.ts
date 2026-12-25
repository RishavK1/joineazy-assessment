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
      professorEmail: 'professor@college.test',
      professorCount: 2,
      studentCount: 12,
      courseCount: 3,
      groupCount: 5,
      assignmentCount: 7,
      acknowledgementCount: 23,
    });

    const counts = await ctx.pool.query<{
      professors: number;
      students: number;
      courses: number;
      enrollments: number;
      groups: number;
      members: number;
      assignments: number;
      individual: number;
      group_assignments: number;
      submissions: number;
      group_acks: number;
    }>(
      `SELECT
         (SELECT count(*)::int FROM users WHERE role = 'professor') AS professors,
         (SELECT count(*)::int FROM users WHERE role = 'student') AS students,
         (SELECT count(*)::int FROM courses) AS courses,
         (SELECT count(*)::int FROM course_enrollments) AS enrollments,
         (SELECT count(*)::int FROM groups) AS groups,
         (SELECT count(*)::int FROM group_members) AS members,
         (SELECT count(*)::int FROM assignments) AS assignments,
         (SELECT count(*)::int FROM assignments WHERE submission_type = 'individual') AS individual,
         (SELECT count(*)::int FROM assignments WHERE submission_type = 'group') AS group_assignments,
         (SELECT count(*)::int FROM submissions) AS submissions,
         (SELECT count(*)::int FROM group_acknowledgements) AS group_acks`,
    );
    expect(counts.rows[0]).toEqual({
      professors: 2,
      students: 12,
      courses: 3,
      enrollments: 26,
      groups: 5,
      members: 16,
      assignments: 7,
      individual: 4,
      group_assignments: 3,
      submissions: 19,
      group_acks: 4,
    });

    const link = await ctx.pool.query<{ onedrive_link: string }>(
      'SELECT DISTINCT onedrive_link FROM assignments',
    );
    expect(link.rows).toEqual([
      {
        onedrive_link:
          'https://1drv.ms/f/c/feafaa3ec7ae5ae9/IgA0FoQkCDNmRo8n7xInb6ZrAdEOf_c5wURKzkow9w76tkg?e=7BAQQ9',
      },
    ]);

    const professorLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'professor@college.test', password: 'DemoProf!2026' });
    expect(professorLogin.status).toBe(200);
    expect(professorLogin.body.user.role).toBe('professor');

    const secondProfessorLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'arjun.verma@college.test', password: 'DemoProf!2026' });
    expect(secondProfessorLogin.status).toBe(200);
    expect(secondProfessorLogin.body.user.role).toBe('professor');

    const studentLogin = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: 'aarav.nair@college.test', password: 'DemoStudent!2026' });
    expect(studentLogin.status).toBe(200);
    expect(studentLogin.body.user.role).toBe('student');

    const courses = await request(ctx.app)
      .get('/api/v1/courses')
      .set({ Authorization: `Bearer ${professorLogin.body.token}` });
    expect(courses.status).toBe(200);
    expect(courses.body.courses).toHaveLength(2);
  });
});
