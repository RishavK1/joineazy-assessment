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
  truncateAll,
  type TestContext,
  type TestUser,
} from '../../test/helpers.js';

const HOUR = 60 * 60 * 1000;

describe('professor analytics routes', () => {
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
    });
    const web = await createCourse(ctx.pool, professor.id, {
      code: 'CS302',
      title: 'Web Engineering',
    });
    const os = await createCourse(ctx.pool, otherProfessor.id, {
      code: 'CS303',
      title: 'Operating Systems',
    });

    const aarav = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
    const bhavna = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
    const chirag = await createStudent(ctx.pool, { fullName: 'Chirag Patel' });
    const diya = await createStudent(ctx.pool, { fullName: 'Diya Singh' });

    await enrollStudent(ctx.pool, dbms.id, aarav.id);
    await enrollStudent(ctx.pool, dbms.id, bhavna.id);
    await enrollStudent(ctx.pool, web.id, aarav.id);
    await enrollStudent(ctx.pool, web.id, bhavna.id);
    await enrollStudent(ctx.pool, web.id, chirag.id);
    await enrollStudent(ctx.pool, os.id, diya.id);

    const atlas = await createGroupRow(ctx.pool, dbms.id, aarav, [bhavna], 'Atlas');

    const a1 = await createAssignmentRow(ctx.pool, {
      courseId: dbms.id,
      createdBy: professor.id,
      title: 'ER diagram report',
      submissionType: 'individual',
      dueDate: new Date(Date.now() + 24 * HOUR),
    });
    const a2 = await createAssignmentRow(ctx.pool, {
      courseId: dbms.id,
      createdBy: professor.id,
      title: 'Normalisation worksheet',
      submissionType: 'group',
      dueDate: new Date(Date.now() - 24 * HOUR),
    });
    const a3 = await createAssignmentRow(ctx.pool, {
      courseId: web.id,
      createdBy: professor.id,
      title: 'Team landing page',
      submissionType: 'group',
      dueDate: new Date(Date.now() + 12 * HOUR),
    });

    const a1Confirm = await ctx.pool.query<{ confirmed_at: Date }>(
      `INSERT INTO submissions (assignment_id, student_id, confirmed_at)
       VALUES ($1, $2, now() - interval '2 hours') RETURNING confirmed_at`,
      [a1.id, aarav.id],
    );
    const a2Confirm = await ctx.pool.query<{ acknowledged_at: Date }>(
      `INSERT INTO group_acknowledgements
         (assignment_id, group_id, course_id, acknowledged_by, acknowledged_at)
       VALUES ($1, $2, $3, $4, now() - interval '30 hours') RETURNING acknowledged_at`,
      [a2.id, atlas.id, dbms.id, aarav.id],
    );

    return {
      professor,
      otherProfessor,
      dbms,
      web,
      os,
      aarav,
      bhavna,
      chirag,
      diya,
      atlas,
      a1,
      a2,
      a3,
      a1At: a1Confirm.rows[0]!.confirmed_at,
      a2At: a2Confirm.rows[0]!.acknowledged_at,
    };
  }

  describe('GET /api/v1/professor/overview', () => {
    it('reports course-aware counts, completion and recent activity for the professor only', async () => {
      const s = await setup();
      const response = await as(s.professor).get('/api/v1/professor/overview');
      expect(response.status).toBe(200);
      expect(response.body.counts).toEqual({
        courses: 2,
        students: 3,
        groups: 1,
        assignments: 3,
        activeAssignments: 2,
      });
      expect(response.body.completion).toEqual({ expected: 7, confirmed: 3, pct: 43 });

      expect(response.body.dueSoon).toEqual([
        expect.objectContaining({
          id: s.a3.id,
          title: 'Team landing page',
          course: { id: s.web.id, code: 'CS302', title: 'Web Engineering' },
          pendingCount: 3,
          eligibleCount: 3,
        }),
        expect.objectContaining({ id: s.a1.id, pendingCount: 1, eligibleCount: 2 }),
      ]);

      expect(response.body.attentionGroups).toEqual([
        {
          id: s.atlas.id,
          name: 'Atlas',
          courseCode: 'CS301',
          memberCount: 2,
          pendingCount: 1,
          overduePendingCount: 0,
        },
      ]);

      expect(response.body.recentConfirmations).toHaveLength(2);
      expect(response.body.recentConfirmations[0]).toMatchObject({
        actorName: 'Aarav Nair',
        groupLabel: null,
        assignmentId: s.a1.id,
        assignmentTitle: 'ER diagram report',
        courseCode: 'CS301',
        timeliness: 'on_time',
      });
      expect(response.body.recentConfirmations[1]).toMatchObject({
        actorName: 'Aarav Nair',
        groupLabel: 'Atlas',
        assignmentId: s.a2.id,
        assignmentTitle: 'Normalisation worksheet',
        courseCode: 'CS301',
        timeliness: 'on_time',
      });
    });

    it('scopes each professor to their own courses', async () => {
      const s = await setup();
      const other = await as(s.otherProfessor).get('/api/v1/professor/overview');
      expect(other.status).toBe(200);
      expect(other.body.counts).toEqual({
        courses: 1,
        students: 1,
        groups: 0,
        assignments: 0,
        activeAssignments: 0,
      });
      expect(other.body.completion).toEqual({ expected: 0, confirmed: 0, pct: 0 });
      expect(other.body.dueSoon).toEqual([]);
      expect(other.body.attentionGroups).toEqual([]);
      expect(other.body.recentConfirmations).toEqual([]);
    });

    it('forbids students and requires authentication', async () => {
      const s = await setup();
      const student = await as(s.aarav).get('/api/v1/professor/overview');
      expect(student.status).toBe(403);
      const anonymous = await request(ctx.app).get('/api/v1/professor/overview');
      expect(anonymous.status).toBe(401);
    });
  });

  describe('GET /api/v1/professor/groups', () => {
    it('lists only groups in the professor courses with course context and completion counts', async () => {
      const s = await setup();
      const response = await as(s.professor).get('/api/v1/professor/groups');
      expect(response.status).toBe(200);
      expect(response.body.groups).toHaveLength(1);
      expect(response.body.groups[0]).toMatchObject({
        id: s.atlas.id,
        name: 'Atlas',
        course: { id: s.dbms.id, code: 'CS301', title: 'Database Systems' },
        leaderName: 'Aarav Nair',
        memberCount: 2,
        expectedConfirmations: 4,
        confirmedCount: 3,
        pendingCount: 1,
        overduePendingCount: 0,
        completionPct: 75,
      });
      expect(response.body.groups[0].members).toEqual([
        expect.objectContaining({ id: s.aarav.id, isLeader: true }),
        expect.objectContaining({ id: s.bhavna.id, isLeader: false }),
      ]);

      const filtered = await as(s.professor).get(`/api/v1/professor/groups?courseId=${s.web.id}`);
      expect(filtered.body.groups).toEqual([]);

      const invalid = await as(s.professor).get('/api/v1/professor/groups?courseId= not-a-uuid');
      expect(invalid.status).toBe(422);

      const other = await as(s.otherProfessor).get('/api/v1/professor/groups');
      expect(other.body.groups).toEqual([]);

      const student = await as(s.aarav).get('/api/v1/professor/groups');
      expect(student.status).toBe(403);
    });
  });

  describe('GET /api/v1/professor/students', () => {
    it('lists students enrolled in the professor courses with status', async () => {
      const s = await setup();
      const response = await as(s.professor).get('/api/v1/professor/students');
      expect(response.status).toBe(200);
      expect(response.body.meta).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });
      expect(response.body.data).toEqual([
        expect.objectContaining({
          id: s.aarav.id,
          fullName: 'Aarav Nair',
          courseCount: 2,
          eligibleCount: 3,
          confirmedCount: 2,
          completionPct: 67,
          status: 'in_progress',
        }),
        expect.objectContaining({
          id: s.bhavna.id,
          eligibleCount: 3,
          confirmedCount: 1,
          completionPct: 33,
          status: 'in_progress',
        }),
        expect.objectContaining({
          id: s.chirag.id,
          courseCount: 1,
          eligibleCount: 1,
          confirmedCount: 0,
          completionPct: 0,
          status: 'not_started',
        }),
      ]);

      const other = await as(s.otherProfessor).get('/api/v1/professor/students');
      expect(other.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Diya Singh',
      ]);
    });

    it('filters by search, courseId and status, and honours pagination', async () => {
      const s = await setup();
      const byName = await as(s.professor).get('/api/v1/professor/students?search=rao');
      expect(byName.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Bhavna Rao',
      ]);

      const byEmail = await as(s.professor).get(
        `/api/v1/professor/students?search=${encodeURIComponent(s.chirag.email)}`,
      );
      expect(byEmail.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Chirag Patel',
      ]);

      const webOnly = await as(s.professor).get(`/api/v1/professor/students?courseId=${s.web.id}`);
      expect(webOnly.body.meta.total).toBe(3);
      expect(webOnly.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Aarav Nair',
        'Bhavna Rao',
        'Chirag Patel',
      ]);

      const dbmsOnly = await as(s.professor).get(
        `/api/v1/professor/students?courseId=${s.dbms.id}`,
      );
      expect(dbmsOnly.body.meta.total).toBe(2);

      const notStarted = await as(s.professor).get('/api/v1/professor/students?status=not_started');
      expect(notStarted.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Chirag Patel',
      ]);

      // A course taught by someone else is treated as an empty result, not a leak.
      const foreign = await as(s.professor).get(`/api/v1/professor/students?courseId=${s.os.id}`);
      expect(foreign.body.meta.total).toBe(0);
      expect(foreign.body.data).toEqual([]);

      const wildcard = await as(s.professor).get('/api/v1/professor/students?search=%25');
      expect(wildcard.body.meta.total).toBe(0);

      const page1 = await as(s.professor).get('/api/v1/professor/students?limit=2&page=1');
      const page2 = await as(s.professor).get('/api/v1/professor/students?limit=2&page=2');
      const beyond = await as(s.professor).get('/api/v1/professor/students?limit=2&page=3');
      expect(page1.body.data).toHaveLength(2);
      expect(page2.body.data).toHaveLength(1);
      expect(beyond.body.data).toEqual([]);
      expect(beyond.body.meta.total).toBe(3);

      const invalidStatus = await as(s.professor).get('/api/v1/professor/students?status=sleeping');
      expect(invalidStatus.status).toBe(422);
      const invalidLimit = await as(s.professor).get('/api/v1/professor/students?limit=100');
      expect(invalidLimit.status).toBe(422);
    });

    it('marks a student complete when all eligible assignments are acknowledged', async () => {
      const s = await setup();
      await ctx.pool.query(
        'INSERT INTO submissions (assignment_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [s.a1.id, s.bhavna.id],
      );

      const complete = await as(s.professor).get(
        `/api/v1/professor/students?courseId=${s.dbms.id}&status=complete`,
      );
      expect(complete.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Aarav Nair',
        'Bhavna Rao',
      ]);
      const webNotStarted = await as(s.professor).get(
        `/api/v1/professor/students?courseId=${s.web.id}&status=not_started`,
      );
      expect(webNotStarted.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Aarav Nair',
        'Bhavna Rao',
        'Chirag Patel',
      ]);
    });
  });

  describe('GET /api/v1/professor/students/:id', () => {
    it('returns assignments, groups and completion for an in-scope student', async () => {
      const s = await setup();
      const response = await as(s.professor).get(`/api/v1/professor/students/${s.aarav.id}`);
      expect(response.status).toBe(200);
      expect(response.body.student).toMatchObject({
        id: s.aarav.id,
        fullName: 'Aarav Nair',
        courseCount: 2,
        eligibleCount: 3,
        confirmedCount: 2,
        completionPct: 67,
      });
      expect(response.body.groups).toEqual([
        {
          id: s.atlas.id,
          name: 'Atlas',
          course: { id: s.dbms.id, code: 'CS301', title: 'Database Systems' },
          isLeader: true,
        },
      ]);
      expect(response.body.assignments.map((item: { title: string }) => item.title).sort()).toEqual(
        ['ER diagram report', 'Normalisation worksheet', 'Team landing page'],
      );
      expect(
        response.body.assignments.find((item: { id: string }) => item.id === s.a2.id),
      ).toMatchObject({
        submissionType: 'group',
        status: 'confirmed',
        course: { id: s.dbms.id },
      });
      expect(
        response.body.assignments.find((item: { id: string }) => item.id === s.a1.id),
      ).toMatchObject({ submissionType: 'individual', status: 'confirmed' });
    });

    it('returns 404 for students outside the professor courses', async () => {
      const s = await setup();
      const other = await as(s.otherProfessor).get(`/api/v1/professor/students/${s.aarav.id}`);
      expect(other.status).toBe(404);
      const missing = await as(s.professor).get(
        '/api/v1/professor/students/2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11',
      );
      expect(missing.status).toBe(404);
      const invalid = await as(s.professor).get('/api/v1/professor/students/not-a-uuid');
      expect(invalid.status).toBe(422);
      const student = await as(s.aarav).get(`/api/v1/professor/students/${s.bhavna.id}`);
      expect(student.status).toBe(403);
    });
  });
});
