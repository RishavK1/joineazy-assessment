import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  auth,
  createAssignmentRow,
  createCourse,
  createGroupRow,
  createProfessor,
  createStudent,
  createTestContext,
  enrollStudent,
  recordGroupAcknowledgement,
  recordSubmission,
  truncateAll,
  type TestContext,
  type TestUser,
} from '../../test/helpers.js';

describe('course routes', () => {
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

  const as = (user: TestUser) => ({
    get: (path: string) => request(ctx.app).get(path).set(auth(user.token)),
  });

  async function setup() {
    const professor = await createProfessor(ctx.pool, { fullName: 'Dr. Meera Krishnan' });
    const otherProfessor = await createProfessor(ctx.pool, { fullName: 'Dr. Arjun Verma' });
    const dbms = await createCourse(ctx.pool, professor.id, {
      code: 'CS301',
      title: 'Database Systems',
      description: 'Relational modelling and SQL.',
    });
    const os = await createCourse(ctx.pool, otherProfessor.id, {
      code: 'CS303',
      title: 'Operating Systems',
    });
    const aarav = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
    const bhavna = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
    await enrollStudent(ctx.pool, dbms.id, aarav.id);
    await enrollStudent(ctx.pool, dbms.id, bhavna.id);
    await enrollStudent(ctx.pool, os.id, aarav.id);
    const atlas = await createGroupRow(ctx.pool, dbms.id, aarav, [bhavna], 'Atlas');
    return { professor, otherProfessor, dbms, os, aarav, bhavna, atlas };
  }

  it('returns enrolled courses with progress for a student', async () => {
    const s = await setup();
    const individual = await createAssignmentRow(ctx.pool, {
      courseId: s.dbms.id,
      createdBy: s.professor.id,
      submissionType: 'individual',
      dueDate: new Date(Date.now() + 60 * 60 * 1000),
    });
    const group = await createAssignmentRow(ctx.pool, {
      courseId: s.dbms.id,
      createdBy: s.professor.id,
      submissionType: 'group',
      dueDate: new Date(Date.now() - 60 * 60 * 1000),
    });
    await recordSubmission(ctx.pool, individual.id, s.aarav.id);
    await recordGroupAcknowledgement(ctx.pool, {
      assignmentId: group.id,
      groupId: s.atlas.id,
      courseId: s.dbms.id,
      acknowledgedBy: s.aarav.id,
    });
    await createAssignmentRow(ctx.pool, {
      courseId: s.os.id,
      createdBy: s.otherProfessor.id,
    });

    const response = await as(s.aarav).get('/api/v1/courses');
    expect(response.status).toBe(200);
    expect(response.body.courses).toHaveLength(2);
    const dbms = response.body.courses.find((course: { id: string }) => course.id === s.dbms.id);
    expect(dbms).toMatchObject({
      code: 'CS301',
      title: 'Database Systems',
      professorName: 'Dr. Meera Krishnan',
      assignmentCount: 2,
      acknowledgedCount: 2,
      pendingCount: 0,
      overduePendingCount: 0,
      completionPct: 100,
      group: { id: s.atlas.id, name: 'Atlas', isLeader: true },
    });
    const os = response.body.courses.find((course: { id: string }) => course.id === s.os.id);
    expect(os).toMatchObject({
      code: 'CS303',
      professorName: 'Dr. Arjun Verma',
      assignmentCount: 1,
      acknowledgedCount: 0,
      pendingCount: 1,
      group: null,
    });
  });

  it('returns taught courses with class analytics for a professor', async () => {
    const s = await setup();
    const individual = await createAssignmentRow(ctx.pool, {
      courseId: s.dbms.id,
      createdBy: s.professor.id,
      dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
    });
    await recordSubmission(ctx.pool, individual.id, s.aarav.id);

    const response = await as(s.professor).get('/api/v1/courses');
    expect(response.status).toBe(200);
    expect(response.body.courses).toHaveLength(1);
    expect(response.body.courses[0]).toMatchObject({
      id: s.dbms.id,
      code: 'CS301',
      professorName: 'Dr. Meera Krishnan',
      assignmentCount: 1,
      activeAssignmentCount: 1,
      studentCount: 2,
      groupCount: 1,
      acknowledgedCount: 1,
      expectedCount: 2,
      pendingCount: 1,
      overduePendingCount: 0,
      completionPct: 50,
    });
  });

  it('returns course detail only for an enrolled student or the teaching professor', async () => {
    const s = await setup();
    const own = await as(s.aarav).get(`/api/v1/courses/${s.dbms.id}`);
    expect(own.status).toBe(200);
    expect(own.body.course.id).toBe(s.dbms.id);

    const notEnrolled = await as(s.bhavna).get(`/api/v1/courses/${s.os.id}`);
    expect(notEnrolled.status).toBe(404);

    const otherProfessor = await as(s.otherProfessor).get(`/api/v1/courses/${s.dbms.id}`);
    expect(otherProfessor.status).toBe(404);

    const teachingProfessor = await as(s.professor).get(`/api/v1/courses/${s.dbms.id}`);
    expect(teachingProfessor.status).toBe(200);

    const invalid = await as(s.aarav).get('/api/v1/courses/not-a-uuid');
    expect(invalid.status).toBe(422);

    const anonymous = await request(ctx.app).get('/api/v1/courses');
    expect(anonymous.status).toBe(401);
  });
});
