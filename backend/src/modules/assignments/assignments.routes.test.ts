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

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const futureIso = (ms: number): string => new Date(Date.now() + ms).toISOString();

describe('assignment routes', () => {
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
    post: (path: string, body?: object) =>
      request(ctx.app)
        .post(path)
        .set(auth(user.token))
        .send(body ?? {}),
    patch: (path: string, body?: object) =>
      request(ctx.app)
        .patch(path)
        .set(auth(user.token))
        .send(body ?? {}),
    delete: (path: string) => request(ctx.app).delete(path).set(auth(user.token)),
  });

  async function setup() {
    const professor = await createProfessor(ctx.pool, { fullName: 'Dr. Meera Krishnan' });
    const otherProfessor = await createProfessor(ctx.pool);
    const dbms = await createCourse(ctx.pool, professor.id, {
      code: 'CS301',
      title: 'Database Systems',
    });
    const web = await createCourse(ctx.pool, professor.id, {
      code: 'CS302',
      title: 'Web Engineering',
    });
    const otherCourse = await createCourse(ctx.pool, otherProfessor.id, {
      code: 'CS303',
      title: 'Operating Systems',
    });
    const aarav = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
    const bhavna = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
    const chirag = await createStudent(ctx.pool, { fullName: 'Chirag Patel' });
    await enrollStudent(ctx.pool, dbms.id, aarav.id);
    await enrollStudent(ctx.pool, dbms.id, bhavna.id);
    await enrollStudent(ctx.pool, web.id, chirag.id);
    return { professor, otherProfessor, dbms, web, otherCourse, aarav, bhavna, chirag };
  }

  const payload = (courseId: string, overrides: Record<string, unknown> = {}) => ({
    courseId,
    title: 'Database design report',
    description: 'Normalise the schema and upload the PDF to OneDrive.',
    dueDate: futureIso(3 * DAY),
    onedriveLink: 'https://1drv.ms/f/s!demo-submission-link',
    submissionType: 'individual',
    ...overrides,
  });

  describe('POST /api/v1/assignments', () => {
    it('creates an assignment for all students enrolled in the chosen course', async () => {
      const s = await setup();
      const response = await as(s.professor).post('/api/v1/assignments', payload(s.dbms.id));

      expect(response.status).toBe(201);
      expect(response.body.assignment).toMatchObject({
        title: 'Database design report',
        submissionType: 'individual',
        state: 'active',
        course: { id: s.dbms.id, code: 'CS301', title: 'Database Systems' },
        summary: {
          eligibleCount: 2,
          confirmedCount: 0,
          pendingCount: 2,
          lateCount: 0,
          overduePendingCount: 0,
          completionPct: 0,
        },
        byGroup: [],
      });
      expect(
        response.body.assignment.byStudent.map((row: { fullName: string }) => row.fullName),
      ).toEqual(['Aarav Nair', 'Bhavna Rao']);
    });

    it('creates a group assignment and lists course groups in byGroup', async () => {
      const s = await setup();
      const response = await as(s.professor).post(
        '/api/v1/assignments',
        payload(s.dbms.id, { submissionType: 'group' }),
      );
      expect(response.status).toBe(201);
      expect(response.body.assignment.submissionType).toBe('group');
      expect(response.body.assignment.byGroup).toEqual([]);
    });

    it('trims and collapses text fields', async () => {
      const s = await setup();
      const response = await as(s.professor).post(
        '/api/v1/assignments',
        payload(s.dbms.id, {
          title: '  Database   design report  ',
          description: '  Normalise\n\n the schema.  ',
        }),
      );
      expect(response.status).toBe(201);
      expect(response.body.assignment.title).toBe('Database design report');
      expect(response.body.assignment.description).toBe('Normalise\n\n the schema.');
    });

    it('rejects a course the professor does not teach', async () => {
      const s = await setup();
      const response = await as(s.professor).post('/api/v1/assignments', payload(s.otherCourse.id));
      expect(response.status).toBe(422);
      expect(response.body.error.fields.courseId).toBe('Choose a course you teach.');
    });

    it('rejects invalid submission types and missing fields', async () => {
      const s = await setup();
      const badType = await as(s.professor).post(
        '/api/v1/assignments',
        payload(s.dbms.id, { submissionType: 'team' }),
      );
      expect(badType.status).toBe(422);
      expect(badType.body.error.fields.submissionType).toBeDefined();

      const badLink = await as(s.professor).post(
        '/api/v1/assignments',
        payload(s.dbms.id, { onedriveLink: 'not-a-url' }),
      );
      expect(badLink.status).toBe(422);
      expect(badLink.body.error.fields.onedriveLink).toBeDefined();
    });

    it('rejects a due date in the past or less than a minute away', async () => {
      const s = await setup();
      const past = await as(s.professor).post(
        '/api/v1/assignments',
        payload(s.dbms.id, { dueDate: futureIso(-HOUR) }),
      );
      const tooSoon = await as(s.professor).post(
        '/api/v1/assignments',
        payload(s.dbms.id, { dueDate: futureIso(30_000) }),
      );
      for (const response of [past, tooSoon]) {
        expect(response.status).toBe(422);
        expect(response.body.error.fields.dueDate).toBe(
          'Choose a due date at least a minute from now.',
        );
      }
    });

    it('forbids students and anonymous callers', async () => {
      const s = await setup();
      const student = await as(s.aarav).post('/api/v1/assignments', payload(s.dbms.id));
      expect(student.status).toBe(403);
      const anonymous = await request(ctx.app).post('/api/v1/assignments').send(payload(s.dbms.id));
      expect(anonymous.status).toBe(401);
    });
  });

  describe('student reads', () => {
    it('lists only assignments in enrolled courses and supports courseId filtering', async () => {
      const s = await setup();
      const dbmsAssignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        title: 'DBMS work',
      });
      await createAssignmentRow(ctx.pool, {
        courseId: s.web.id,
        createdBy: s.professor.id,
        title: 'Web work',
      });
      await createAssignmentRow(ctx.pool, {
        courseId: s.otherCourse.id,
        createdBy: s.otherProfessor.id,
        title: 'OS work',
      });

      const all = await as(s.aarav).get('/api/v1/assignments');
      expect(all.status).toBe(200);
      expect(all.body.assignments.map((item: { title: string }) => item.title)).toEqual([
        'DBMS work',
      ]);
      expect(all.body.summary).toEqual({
        total: 1,
        submitted: 0,
        submittedLate: 0,
        pending: 1,
        overdue: 0,
      });
      expect(all.body.assignments[0]).toMatchObject({
        id: dbmsAssignment.id,
        submissionType: 'individual',
        course: { id: s.dbms.id, code: 'CS301' },
        myStatus: 'pending',
      });

      const filtered = await as(s.aarav).get(`/api/v1/assignments?courseId=${s.web.id}`);
      expect(filtered.body.assignments).toEqual([]);

      const badCourse = await as(s.aarav).get('/api/v1/assignments?courseId=nope');
      expect(badCourse.status).toBe(422);
    });

    it('returns 404 for another course assignment and includes course context', async () => {
      const s = await setup();
      const dbmsAssignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
      });
      const webAssignment = await createAssignmentRow(ctx.pool, {
        courseId: s.web.id,
        createdBy: s.professor.id,
      });

      const own = await as(s.aarav).get(`/api/v1/assignments/${dbmsAssignment.id}`);
      expect(own.status).toBe(200);
      expect(own.body.assignment).toMatchObject({
        submissionType: 'individual',
        canAcknowledge: true,
        acknowledgeBlockedReason: null,
        course: {
          id: s.dbms.id,
          code: 'CS301',
          title: 'Database Systems',
          professorName: 'Dr. Meera Krishnan',
        },
        isOverdue: false,
      });

      const other = await as(s.aarav).get(`/api/v1/assignments/${webAssignment.id}`);
      expect(other.status).toBe(404);
    });

    it('marks overdue pending assignments and shows submitted status after acknowledgement', async () => {
      const s = await setup();
      const assignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        dueDate: new Date(Date.now() - HOUR),
      });
      const pending = await as(s.aarav).get(`/api/v1/assignments/${assignment.id}`);
      expect(pending.body.assignment).toMatchObject({
        state: 'closed',
        myStatus: 'pending',
        isOverdue: true,
        canAcknowledge: true,
      });

      await recordSubmission(ctx.pool, assignment.id, s.aarav.id, new Date(Date.now() - 2 * HOUR));
      const submitted = await as(s.aarav).get(`/api/v1/assignments/${assignment.id}`);
      expect(submitted.body.assignment).toMatchObject({
        myStatus: 'submitted',
        isOverdue: false,
        canAcknowledge: false,
      });
    });
  });

  describe('PATCH and DELETE', () => {
    it('updates fields and locks course and submission type once acknowledged', async () => {
      const s = await setup();
      const created = await as(s.professor).post('/api/v1/assignments', payload(s.dbms.id));
      const id = created.body.assignment.id;

      const renamed = await as(s.professor).patch(`/api/v1/assignments/${id}`, {
        title: 'Updated title',
      });
      expect(renamed.status).toBe(200);
      expect(renamed.body.assignment.title).toBe('Updated title');

      const foreignCourse = await as(s.professor).patch(`/api/v1/assignments/${id}`, {
        courseId: s.otherCourse.id,
      });
      expect(foreignCourse.status).toBe(422);
      expect(foreignCourse.body.error.fields.courseId).toBe('Choose a course you teach.');

      await recordSubmission(ctx.pool, id, s.aarav.id);
      const lockedCourse2 = await as(s.professor).patch(`/api/v1/assignments/${id}`, {
        courseId: s.web.id,
      });
      expect(lockedCourse2.status).toBe(409);
      expect(lockedCourse2.body.error.code).toBe('COURSE_LOCKED');

      const lockedType = await as(s.professor).patch(`/api/v1/assignments/${id}`, {
        submissionType: 'group',
      });
      expect(lockedType.status).toBe(409);
      expect(lockedType.body.error.code).toBe('SUBMISSION_TYPE_LOCKED');

      const stillRenamed = await as(s.professor).patch(`/api/v1/assignments/${id}`, {
        description: 'A new description.',
      });
      expect(stillRenamed.status).toBe(200);
    });

    it('keeps assignments private to the professor who teaches the course', async () => {
      const s = await setup();
      const created = await as(s.professor).post('/api/v1/assignments', payload(s.dbms.id));
      const id = created.body.assignment.id;

      const list = await as(s.otherProfessor).get('/api/v1/assignments');
      expect(list.status).toBe(200);
      expect(list.body.assignments).toEqual([]);

      const detail = await as(s.otherProfessor).get(`/api/v1/assignments/${id}`);
      expect(detail.status).toBe(404);
      const update = await as(s.otherProfessor).patch(`/api/v1/assignments/${id}`, {
        title: 'Hijack',
      });
      expect(update.status).toBe(404);
      const remove = await as(s.otherProfessor).delete(`/api/v1/assignments/${id}`);
      expect(remove.status).toBe(404);
    });

    it('deletes an assignment and reports how many acknowledgements were removed', async () => {
      const s = await setup();
      const assignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
      });
      await recordSubmission(ctx.pool, assignment.id, s.aarav.id);
      await recordSubmission(ctx.pool, assignment.id, s.bhavna.id);

      const response = await as(s.professor).delete(`/api/v1/assignments/${assignment.id}`);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ deletedId: assignment.id, deletedAcknowledgements: 2 });

      const after = await as(s.professor).get(`/api/v1/assignments/${assignment.id}`);
      expect(after.status).toBe(404);
    });
  });

  describe('professor reads', () => {
    it('computes progress from individual acknowledgements and group leader acknowledgements', async () => {
      const s = await setup();
      const atlas = await createGroupRow(ctx.pool, s.dbms.id, s.aarav, [s.bhavna], 'Atlas');

      const individual = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        submissionType: 'individual',
      });
      await recordSubmission(ctx.pool, individual.id, s.aarav.id);

      const group = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        submissionType: 'group',
      });
      await recordGroupAcknowledgement(ctx.pool, {
        assignmentId: group.id,
        groupId: atlas.id,
        courseId: s.dbms.id,
        acknowledgedBy: s.aarav.id,
      });

      const list = await as(s.professor).get('/api/v1/assignments');
      expect(list.status).toBe(200);
      expect(list.body.assignments).toHaveLength(2);
      const individualRow = list.body.assignments.find(
        (item: { id: string }) => item.id === individual.id,
      );
      expect(individualRow).toMatchObject({
        eligibleCount: 2,
        confirmedCount: 1,
        pendingCount: 1,
        completionPct: 50,
        submissionType: 'individual',
      });
      const groupRow = list.body.assignments.find((item: { id: string }) => item.id === group.id);
      expect(groupRow).toMatchObject({
        eligibleCount: 2,
        confirmedCount: 2,
        pendingCount: 0,
        completionPct: 100,
        submissionType: 'group',
      });

      const detail = await as(s.professor).get(`/api/v1/assignments/${group.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.assignment.byGroup).toEqual([
        expect.objectContaining({
          groupId: atlas.id,
          name: 'Atlas',
          leaderName: s.aarav.fullName,
          memberCount: 2,
          confirmedCount: 2,
          completionPct: 100,
          status: 'complete',
          acknowledgedByName: s.aarav.fullName,
        }),
      ]);
      expect(
        detail.body.assignment.byStudent.every(
          (row: { status: string }) => row.status === 'confirmed',
        ),
      ).toBe(true);
    });
  });
});
