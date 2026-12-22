import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  auth,
  createAdmin,
  createAssignmentRow,
  createGroupRow,
  createStudent,
  createTestContext,
  truncateAll,
  type TestContext,
  type TestUser,
} from '../../test/helpers.js';

const HOUR = 60 * 60 * 1000;

describe('submission confirmation routes', () => {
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

  const confirm = (user: TestUser, assignmentId: string) =>
    as(user).post(`/api/v1/assignments/${assignmentId}/confirm`);

  describe('POST /api/v1/assignments/:id/confirm', () => {
    it('C1: records an on-time confirmation once and rejects a repeat with the original time', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool);
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: new Date(Date.now() + 2 * HOUR),
      });

      const first = await confirm(student, assignment.id);

      expect(first.status).toBe(201);
      expect(first.body.submission).toEqual({
        assignmentId: assignment.id,
        confirmedAt: expect.any(String),
        timeliness: 'on_time',
      });
      const confirmedAt = new Date(first.body.submission.confirmedAt).getTime();
      expect(Math.abs(confirmedAt - Date.now())).toBeLessThan(10_000);

      const second = await confirm(student, assignment.id);
      expect(second.status).toBe(409);
      expect(second.body.error).toEqual({
        code: 'ALREADY_CONFIRMED',
        message: 'You have already confirmed this submission.',
        details: { confirmedAt: first.body.submission.confirmedAt },
      });

      const rows = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM submissions WHERE assignment_id = $1 AND student_id = $2',
        [assignment.id, student.id],
      );
      expect(rows.rows[0]!.count).toBe(1);
    });

    it('C1: a burst of concurrent confirms creates exactly one confirmation', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool);
      const assignment = await createAssignmentRow(ctx.pool, { createdBy: admin.id });

      const responses = await Promise.all(
        Array.from({ length: 5 }, () => confirm(student, assignment.id)),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([201, 409, 409, 409, 409]);
      for (const response of responses.filter((r) => r.status === 409)) {
        expect(response.body.error.code).toBe('ALREADY_CONFIRMED');
      }
      const rows = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM submissions WHERE assignment_id = $1',
        [assignment.id],
      );
      expect(rows.rows[0]!.count).toBe(1);
    });

    it('allows every member of a targeted group to confirm and reflects it in the group roll', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member], 'Atlas');
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        target: { type: 'groups', groupIds: [group.id] },
      });

      expect((await confirm(owner, assignment.id)).status).toBe(201);
      expect((await confirm(member, assignment.id)).status).toBe(201);

      const detail = await as(member).get(`/api/v1/assignments/${assignment.id}`);
      expect(detail.body.assignment.group).toMatchObject({ confirmed: 2, expected: 2 });

      const adminDetail = await as(admin).get(`/api/v1/assignments/${assignment.id}`);
      expect(adminDetail.body.assignment.byGroup[0]).toMatchObject({
        confirmedCount: 2,
        completionPct: 100,
        status: 'complete',
      });
    });

    it('C2: returns the same 404 for ineligible, ungrouped and missing assignments', async () => {
      const admin = await createAdmin(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool);
      const bravoOwner = await createStudent(ctx.pool);
      const loner = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [], 'Atlas');
      await createGroupRow(ctx.pool, bravoOwner, [], 'Bravo');
      const groupTask = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        target: { type: 'groups', groupIds: [atlas.id] },
      });

      const inOtherGroup = await confirm(bravoOwner, groupTask.id);
      const ungrouped = await confirm(loner, groupTask.id);
      const missing = await confirm(atlasOwner, '2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11');

      for (const response of [inOtherGroup, ungrouped, missing]) {
        expect(response.status).toBe(404);
        expect(response.body.error).toEqual({
          code: 'ASSIGNMENT_NOT_FOUND',
          message: 'This assignment is not available.',
        });
      }
      const rows = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM submissions',
      );
      expect(rows.rows[0]!.count).toBe(0);
    });

    it('rejects a malformed assignment id with 422 and requires a signed-in student', async () => {
      const student = await createStudent(ctx.pool);

      const malformed = await confirm(student, 'not-a-uuid');
      const anonymous = await request(ctx.app).post(
        '/api/v1/assignments/2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11/confirm',
      );

      expect(malformed.status).toBe(422);
      expect(malformed.body.error.fields.id).toBe('This identifier is not valid.');
      expect(anonymous.status).toBe(401);
    });

    it('C3: forbids professors from confirming on behalf of students', async () => {
      const admin = await createAdmin(ctx.pool);
      const assignment = await createAssignmentRow(ctx.pool, { createdBy: admin.id });

      const response = await confirm(admin, assignment.id);

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
      const rows = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM submissions',
      );
      expect(rows.rows[0]!.count).toBe(0);
    });

    it('C4: accepts a late confirmation and labels it late everywhere it is read', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool);
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: new Date(Date.now() - HOUR),
      });

      const response = await confirm(student, assignment.id);

      expect(response.status).toBe(201);
      expect(response.body.submission.timeliness).toBe('late');

      const studentDetail = await as(student).get(`/api/v1/assignments/${assignment.id}`);
      expect(studentDetail.body.assignment).toMatchObject({
        state: 'closed',
        myStatus: 'submitted_late',
        isOverdue: false,
      });

      const list = await as(student).get('/api/v1/assignments');
      expect(list.body.summary).toMatchObject({ submittedLate: 1, overdue: 0, submitted: 0 });

      const adminDetail = await as(admin).get(`/api/v1/assignments/${assignment.id}`);
      expect(adminDetail.body.assignment.summary).toMatchObject({
        confirmedCount: 1,
        pendingCount: 0,
        lateCount: 1,
        overduePendingCount: 0,
      });
      expect(adminDetail.body.assignment.byStudent[0]).toMatchObject({
        status: 'confirmed_late',
        timeliness: 'late',
        confirmedAt: response.body.submission.confirmedAt,
      });
      expect(adminDetail.body.assignment.byGroup).toEqual([]);

      const adminList = await as(admin).get('/api/v1/assignments');
      expect(adminList.body.assignments[0]).toMatchObject({
        state: 'closed',
        confirmedCount: 1,
        pendingCount: 0,
        overduePendingCount: 0,
        completionPct: 100,
      });
    });

    it('C5: keeps a confirmation after the student leaves the group and counts it again when their new group is targeted', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const otherOwner = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, owner, [member], 'Atlas');
      const bravo = await createGroupRow(ctx.pool, otherOwner, [], 'Bravo');
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        target: { type: 'groups', groupIds: [atlas.id] },
      });

      expect((await confirm(member, assignment.id)).status).toBe(201);
      expect((await as(member).post(`/api/v1/groups/${atlas.id}/leave`)).status).toBe(200);
      expect((await as(member).post('/api/v1/groups', { name: 'Charlie' })).status).toBe(201);
      const charlieResponse = await as(member).get('/api/v1/groups/me');
      const charlieId = charlieResponse.body.group.id as string;

      // Atlas now has no confirmations from current members, so it can be dropped.
      const afterLeaving = await as(admin).get(`/api/v1/assignments/${assignment.id}`);
      expect(afterLeaving.body.assignment.summary).toMatchObject({
        eligibleCount: 1,
        confirmedCount: 0,
        pendingCount: 1,
      });
      expect(afterLeaving.body.assignment.totalConfirmationCount).toBe(1);

      const retargeted = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        target: { type: 'groups', groupIds: [bravo.id, charlieId] },
      });

      expect(retargeted.status).toBe(200);
      expect(retargeted.body.assignment.summary).toMatchObject({
        eligibleCount: 2,
        confirmedCount: 1,
        pendingCount: 1,
        lateCount: 0,
      });
      expect(
        retargeted.body.assignment.byStudent.find((row: { id: string }) => row.id === member.id),
      ).toMatchObject({ status: 'confirmed', groupName: 'Charlie' });
      // The stored confirmation is still the original one, so a repeat is refused.
      const repeat = await confirm(member, assignment.id);
      expect(repeat.status).toBe(409);
      expect(repeat.body.error.code).toBe('ALREADY_CONFIRMED');
    });

    it('P12: a confirm racing an assignment delete always leaves a consistent state', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool);

      for (let round = 0; round < 4; round += 1) {
        const assignment = await createAssignmentRow(ctx.pool, { createdBy: admin.id });
        const [deleted, confirmed] = await Promise.all([
          as(admin).delete(`/api/v1/assignments/${assignment.id}`),
          confirm(student, assignment.id),
        ]);

        expect(deleted.status).toBe(200);
        expect(deleted.body.deletedId).toBe(assignment.id);
        expect([201, 404]).toContain(confirmed.status);
        if (confirmed.status === 201) {
          expect(deleted.body.deletedConfirmations).toBe(1);
        } else {
          expect(deleted.body.deletedConfirmations).toBe(0);
          expect(confirmed.body.error.code).toBe('ASSIGNMENT_NOT_FOUND');
        }

        const orphans = await ctx.pool.query('SELECT 1 FROM submissions WHERE assignment_id = $1', [
          assignment.id,
        ]);
        expect(orphans.rowCount).toBe(0);
      }
    });
  });
});
