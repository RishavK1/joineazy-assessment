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

describe('submission acknowledgement routes', () => {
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
  });

  async function setup() {
    const professor = await createProfessor(ctx.pool);
    const dbms = await createCourse(ctx.pool, professor.id, { code: 'CS301' });
    const web = await createCourse(ctx.pool, professor.id, { code: 'CS302' });
    const aarav = await createStudent(ctx.pool, { fullName: 'Aarav Nair' }); // Atlas leader
    const bhavna = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' }); // Atlas member
    const chirag = await createStudent(ctx.pool, { fullName: 'Chirag Patel' }); // ungrouped
    const diya = await createStudent(ctx.pool, { fullName: 'Diya Singh' }); // Bravo leader
    const eshan = await createStudent(ctx.pool, { fullName: 'Eshan Gupta' }); // Bravo member
    for (const student of [aarav, bhavna, chirag, diya, eshan]) {
      await enrollStudent(ctx.pool, dbms.id, student.id);
    }
    await enrollStudent(ctx.pool, web.id, chirag.id);
    const atlas = await createGroupRow(ctx.pool, dbms.id, aarav, [bhavna], 'Atlas');
    const bravo = await createGroupRow(ctx.pool, dbms.id, diya, [eshan], 'Bravo');
    return { professor, dbms, web, aarav, bhavna, chirag, diya, eshan, atlas, bravo };
  }

  describe('individual assignments', () => {
    it('acknowledges once, returns timeliness and rejects a repeat', async () => {
      const s = await setup();
      const assignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        submissionType: 'individual',
      });

      const first = await as(s.aarav).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(first.status).toBe(201);
      expect(first.body.submission).toMatchObject({
        assignmentId: assignment.id,
        timeliness: 'on_time',
        submissionType: 'individual',
        groupId: null,
        affectedStudentIds: [s.aarav.id],
      });
      expect(typeof first.body.submission.confirmedAt).toBe('string');

      const second = await as(s.aarav).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe('ALREADY_CONFIRMED');
      expect(second.body.error.message).toBe('You have already acknowledged this submission.');
      expect(second.body.error.details.confirmedAt).toEqual(expect.any(String));

      // A different student is unaffected.
      const other = await as(s.bhavna).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(other.status).toBe(201);
    });

    it('labels an acknowledgement after the due date as late', async () => {
      const s = await setup();
      const assignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        dueDate: new Date(Date.now() - HOUR),
      });
      const response = await as(s.aarav).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(response.status).toBe(201);
      expect(response.body.submission.timeliness).toBe('late');
    });
  });

  describe('group assignments', () => {
    it('lets only the group leader acknowledge and reflects it for every member', async () => {
      const s = await setup();
      const assignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        submissionType: 'group',
      });

      const memberAttempt = await as(s.bhavna).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(memberAttempt.status).toBe(403);
      expect(memberAttempt.body.error.code).toBe('LEADER_ONLY');
      expect(memberAttempt.body.error.message).toBe(
        'Only the group leader can acknowledge this group assignment.',
      );

      const before = await as(s.bhavna).get(`/api/v1/assignments/${assignment.id}`);
      expect(before.body.assignment).toMatchObject({
        submissionType: 'group',
        myStatus: 'pending',
        canAcknowledge: false,
        acknowledgeBlockedReason: 'leader_only',
        group: {
          id: s.atlas.id,
          name: 'Atlas',
          leaderName: 'Aarav Nair',
          isLeader: false,
          acknowledged: false,
        },
      });

      const leaderAttempt = await as(s.aarav).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(leaderAttempt.status).toBe(201);
      expect(leaderAttempt.body.submission).toMatchObject({
        submissionType: 'group',
        groupId: s.atlas.id,
        timeliness: 'on_time',
      });
      expect(leaderAttempt.body.submission.affectedStudentIds.sort()).toEqual(
        [s.aarav.id, s.bhavna.id].sort(),
      );

      const memberAfter = await as(s.bhavna).get(`/api/v1/assignments/${assignment.id}`);
      expect(memberAfter.body.assignment).toMatchObject({
        myStatus: 'submitted',
        isOverdue: false,
        canAcknowledge: false,
        acknowledgeBlockedReason: null,
        group: {
          acknowledged: true,
          acknowledgedByName: 'Aarav Nair',
          leaderId: s.aarav.id,
          isLeader: false,
          confirmed: 2,
          expected: 2,
        },
      });
      expect(memberAfter.body.assignment.confirmedAt).toBe(
        leaderAttempt.body.submission.confirmedAt,
      );
      expect(memberAfter.body.assignment.group.members).toEqual([
        expect.objectContaining({ id: s.aarav.id, isYou: false, isLeader: true, confirmed: true }),
        expect.objectContaining({ id: s.bhavna.id, isYou: true, isLeader: false, confirmed: true }),
      ]);

      const list = await as(s.bhavna).get('/api/v1/assignments');
      expect(list.body.assignments[0]).toMatchObject({
        myStatus: 'submitted',
        submissionType: 'group',
        groupProgress: {
          groupName: 'Atlas',
          acknowledged: true,
          confirmed: 2,
          expected: 2,
        },
      });

      // Bravo's acknowledgement is independent and still pending.
      const bravo = await as(s.eshan).get(`/api/v1/assignments/${assignment.id}`);
      expect(bravo.body.assignment.myStatus).toBe('pending');
      expect(bravo.body.assignment.group.acknowledged).toBe(false);
    });

    it('rejects a second leader acknowledgement with the group already-acknowledged conflict', async () => {
      const s = await setup();
      const assignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        submissionType: 'group',
      });
      const first = await as(s.aarav).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(first.status).toBe(201);

      const second = await as(s.aarav).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe('ALREADY_CONFIRMED');
      expect(second.body.error.message).toBe(
        'Your group has already acknowledged this submission.',
      );

      const member = await as(s.bhavna).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(member.status).toBe(403);
    });

    it('requires a course group for group assignments', async () => {
      const s = await setup();
      const assignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        submissionType: 'group',
      });
      const attempt = await as(s.chirag).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(attempt.status).toBe(409);
      expect(attempt.body.error.code).toBe('GROUP_REQUIRED');

      const detail = await as(s.chirag).get(`/api/v1/assignments/${assignment.id}`);
      expect(detail.body.assignment).toMatchObject({
        canAcknowledge: false,
        acknowledgeBlockedReason: 'group_required',
        group: null,
      });
    });

    it("keeps a student's groups in different courses independent", async () => {
      const s = await setup();
      const webGroup = await createGroupRow(ctx.pool, s.web.id, s.chirag, [], 'Web Solo');
      const dbmsAssignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
        submissionType: 'group',
      });
      const webAssignment = await createAssignmentRow(ctx.pool, {
        courseId: s.web.id,
        createdBy: s.professor.id,
        submissionType: 'group',
      });

      const dbmsAttempt = await as(s.chirag).post(
        `/api/v1/assignments/${dbmsAssignment.id}/confirm`,
      );
      expect(dbmsAttempt.status).toBe(409);
      expect(dbmsAttempt.body.error.code).toBe('GROUP_REQUIRED');

      const webAttempt = await as(s.chirag).post(`/api/v1/assignments/${webAssignment.id}/confirm`);
      expect(webAttempt.status).toBe(201);
      expect(webAttempt.body.submission.groupId).toBe(webGroup.id);
    });
  });

  describe('access control', () => {
    it('returns 404 to a student not enrolled in the course and 403 to professors', async () => {
      const s = await setup();
      const loner = await createStudent(ctx.pool, { fullName: 'Loner Student' });
      const assignment = await createAssignmentRow(ctx.pool, {
        courseId: s.dbms.id,
        createdBy: s.professor.id,
      });

      const notEnrolled = await as(loner).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(notEnrolled.status).toBe(404);

      const professor = await as(s.professor).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(professor.status).toBe(403);

      const anonymous = await request(ctx.app).post(`/api/v1/assignments/${assignment.id}/confirm`);
      expect(anonymous.status).toBe(401);

      const missing = await as(s.aarav).post(
        '/api/v1/assignments/2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11/confirm',
      );
      expect(missing.status).toBe(404);
    });
  });
});
