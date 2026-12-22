import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  auth,
  createAdmin,
  createAssignmentRow,
  createGroupRow,
  createStudent,
  createTestContext,
  recordSubmission,
  truncateAll,
  type TestContext,
  type TestUser,
} from '../../test/helpers.js';

describe('group routes', () => {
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

  describe('GET /api/v1/groups/me', () => {
    it('returns null for a student without a group', async () => {
      const student = await createStudent(ctx.pool);

      const response = await as(student).get('/api/v1/groups/me');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ group: null });
    });

    it('lists the owner first, then members in join order, with consequence counts', async () => {
      const owner = await createStudent(ctx.pool, { fullName: 'Zoya Khan' });
      const early = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
      const late = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
      const group = await createGroupRow(ctx.pool, owner, [late, early], 'Atlas');
      await ctx.pool.query(
        `UPDATE group_members SET joined_at = CASE student_id
           WHEN $1 THEN now() - interval '3 hours'
           WHEN $2 THEN now() - interval '2 hours'
           WHEN $3 THEN now() - interval '1 hour'
         END
         WHERE group_id = $4`,
        [owner.id, early.id, late.id, group.id],
      );

      const response = await as(early).get('/api/v1/groups/me');

      expect(response.status).toBe(200);
      const body = response.body.group;
      expect(body).toMatchObject({
        id: group.id,
        name: 'Atlas',
        ownerId: owner.id,
        targetedAssignmentCount: 0,
        confirmedOnTargetedCount: 0,
      });
      expect(body.members.map((m: { fullName: string }) => m.fullName)).toEqual([
        'Zoya Khan',
        'Aarav Nair',
        'Bhavna Rao',
      ]);
      expect(body.members.map((m: { isOwner: boolean }) => m.isOwner)).toEqual([
        true,
        false,
        false,
      ]);
      expect(body.members[0]).toMatchObject({
        id: owner.id,
        email: owner.email,
        studentCode: owner.studentCode,
        joinedAt: expect.any(String),
      });
    });

    it('rejects professors with 403', async () => {
      const admin = await createAdmin(ctx.pool);

      const response = await as(admin).get('/api/v1/groups/me');

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    });

    it('requires a token', async () => {
      const response = await request(ctx.app).get('/api/v1/groups/me');
      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/v1/groups', () => {
    it('creates a group, makes the creator the owner, and trims the name', async () => {
      const owner = await createStudent(ctx.pool, { fullName: 'Ishita Menon' });

      const response = await as(owner).post('/api/v1/groups', { name: '  Team   Atlas  ' });

      expect(response.status).toBe(201);
      expect(response.body.group).toMatchObject({
        name: 'Team Atlas',
        ownerId: owner.id,
        targetedAssignmentCount: 0,
        confirmedOnTargetedCount: 0,
      });
      expect(response.body.group.members).toEqual([
        expect.objectContaining({ id: owner.id, fullName: 'Ishita Menon', isOwner: true }),
      ]);
    });

    it('G1: rejects a second group for the same student with 409', async () => {
      const owner = await createStudent(ctx.pool);
      await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const response = await as(owner).post('/api/v1/groups', { name: 'Bravo' });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('ALREADY_IN_GROUP');
      const count = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM groups',
      );
      expect(count.rows[0]!.count).toBe(1);
    });

    it('G2: two concurrent creates by one student yield one group and one 409', async () => {
      const owner = await createStudent(ctx.pool);

      const responses = await Promise.all([
        as(owner).post('/api/v1/groups', { name: 'Atlas' }),
        as(owner).post('/api/v1/groups', { name: 'Bravo' }),
      ]);

      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      const conflict = responses.find((r) => r.status === 409)!;
      expect(conflict.body.error.code).toBe('ALREADY_IN_GROUP');
      const count = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM groups',
      );
      expect(count.rows[0]!.count).toBe(1);
    });

    it('rejects a group name that differs only by case from an existing group', async () => {
      const first = await createStudent(ctx.pool);
      const second = await createStudent(ctx.pool);
      await createGroupRow(ctx.pool, first, [], 'Atlas');

      const response = await as(second).post('/api/v1/groups', { name: 'ATLAS' });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('GROUP_NAME_TAKEN');
      expect(response.body.error.fields).toEqual({
        name: 'A group with this name already exists. Try another name.',
      });
    });

    it('G14: rejects blank or one character names with a field error', async () => {
      const owner = await createStudent(ctx.pool);

      const blank = await as(owner).post('/api/v1/groups', { name: '    ' });
      const short = await as(owner).post('/api/v1/groups', { name: 'A' });

      expect(blank.status).toBe(422);
      expect(short.status).toBe(422);
      expect(short.body.error.fields.name).toBe('Use 2 to 60 characters for the group name.');
    });

    it('G14: trims surrounding spaces before applying the 60 character limit', async () => {
      const owner = await createStudent(ctx.pool);
      const name = `${'A'.repeat(60)}`;

      const response = await as(owner).post('/api/v1/groups', { name: `   ${name}   ` });

      expect(response.status).toBe(201);
      expect(response.body.group.name).toBe(name);

      const other = await createStudent(ctx.pool);
      const tooLong = await as(other).post('/api/v1/groups', { name: 'B'.repeat(61) });
      expect(tooLong.status).toBe(422);
      expect(tooLong.body.error.fields.name).toBe('Use 2 to 60 characters for the group name.');
    });
  });

  describe('PATCH /api/v1/groups/:id', () => {
    it('lets the owner rename the group, including a change of letter case', async () => {
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const renamed = await as(owner).patch(`/api/v1/groups/${group.id}`, { name: 'Atlas Prime' });
      expect(renamed.status).toBe(200);
      expect(renamed.body.group.name).toBe('Atlas Prime');

      const recased = await as(owner).patch(`/api/v1/groups/${group.id}`, { name: 'atlas prime' });
      expect(recased.status).toBe(200);
      expect(recased.body.group.name).toBe('atlas prime');
    });

    it('G3: treats renaming to the current name as a no-op success', async () => {
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const response = await as(owner).patch(`/api/v1/groups/${group.id}`, { name: 'Atlas' });

      expect(response.status).toBe(200);
      expect(response.body.group.name).toBe('Atlas');
    });

    it('G3: rejects a name taken by another group in a different case', async () => {
      const first = await createStudent(ctx.pool);
      const second = await createStudent(ctx.pool);
      await createGroupRow(ctx.pool, first, [], 'Atlas');
      const bravo = await createGroupRow(ctx.pool, second, [], 'Bravo');

      const response = await as(second).patch(`/api/v1/groups/${bravo.id}`, { name: 'atlas' });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('GROUP_NAME_TAKEN');
    });

    it('G8: forbids a non-owner member and hides the group from non-members', async () => {
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const outsider = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member], 'Atlas');

      const byMember = await as(member).patch(`/api/v1/groups/${group.id}`, { name: 'Ours' });
      const byOutsider = await as(outsider).patch(`/api/v1/groups/${group.id}`, { name: 'Mine' });

      expect(byMember.status).toBe(403);
      expect(byMember.body.error.code).toBe('NOT_GROUP_OWNER');
      expect(byOutsider.status).toBe(404);
      expect(byOutsider.body.error.code).toBe('GROUP_NOT_FOUND');
    });

    it('returns 404 for a group that does not exist and 422 for a malformed id', async () => {
      const owner = await createStudent(ctx.pool);

      const missing = await as(owner).patch('/api/v1/groups/2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11', {
        name: 'Ghost',
      });
      const malformed = await as(owner).patch('/api/v1/groups/not-a-uuid', { name: 'Ghost' });

      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('GROUP_NOT_FOUND');
      expect(malformed.status).toBe(422);
      expect(malformed.body.error.fields).toEqual({ id: 'This identifier is not valid.' });
    });
  });

  describe('POST /api/v1/groups/:id/members', () => {
    it('G4: adds a student by email and another by mixed-case student ID', async () => {
      const owner = await createStudent(ctx.pool);
      const byEmail = await createStudent(ctx.pool, { email: 'rohan.verma@college.test' });
      const byCode = await createStudent(ctx.pool, { studentCode: '2023UCS3007' });
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const first = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: '  Rohan.Verma@college.test ',
      });
      const second = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: '2023ucs3007',
      });

      expect(first.status).toBe(201);
      expect(first.body.member).toMatchObject({ id: byEmail.id, fullName: byEmail.fullName });
      expect(second.status).toBe(201);
      expect(second.body.member).toMatchObject({ id: byCode.id, studentCode: '2023UCS3007' });
      expect(typeof second.body.member.joinedAt).toBe('string');

      const me = await as(owner).get('/api/v1/groups/me');
      expect(me.body.group.members).toHaveLength(3);
    });

    it('G4: never adds a professor or an unknown identifier', async () => {
      const owner = await createStudent(ctx.pool);
      const admin = await createAdmin(ctx.pool, { email: 'professor@college.test' });
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const professor = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: admin.email,
      });
      const stranger = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: 'nobody@college.test',
      });
      const unknownCode = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: '2023UCS0000',
      });

      for (const response of [professor, stranger, unknownCode]) {
        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('STUDENT_NOT_FOUND');
      }
    });

    it('G5: rejects adding yourself', async () => {
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const byEmail = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: owner.email,
      });
      const byCode = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: owner.studentCode,
      });

      expect(byEmail.status).toBe(409);
      expect(byEmail.body.error.code).toBe('SELF_ADD');
      expect(byCode.status).toBe(409);
      expect(byCode.body.error.code).toBe('SELF_ADD');
    });

    it('G6: rejects an existing member and a student who is in another group', async () => {
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const otherOwner = await createStudent(ctx.pool);
      const taken = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member], 'Atlas');
      await createGroupRow(ctx.pool, otherOwner, [taken], 'Bravo');

      const duplicate = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: member.email,
      });
      const inAnother = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: taken.email,
      });

      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('ALREADY_IN_GROUP');
      expect(inAnother.status).toBe(409);
      expect(inAnother.body.error.code).toBe('STUDENT_IN_ANOTHER_GROUP');
      const members = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM group_members WHERE group_id = $1',
        [group.id],
      );
      expect(members.rows[0]!.count).toBe(2);
    });

    it('G7: two groups racing for the same student produce one success and one 409', async () => {
      const ownerA = await createStudent(ctx.pool);
      const ownerB = await createStudent(ctx.pool);
      const target = await createStudent(ctx.pool, { email: 'target@college.test' });
      const groupA = await createGroupRow(ctx.pool, ownerA, [], 'Atlas');
      const groupB = await createGroupRow(ctx.pool, ownerB, [], 'Bravo');

      const responses = await Promise.all([
        as(ownerA).post(`/api/v1/groups/${groupA.id}/members`, { identifier: target.email }),
        as(ownerB).post(`/api/v1/groups/${groupB.id}/members`, { identifier: target.email }),
      ]);

      expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      const conflict = responses.find((r) => r.status === 409)!;
      expect(conflict.body.error.code).toBe('STUDENT_IN_ANOTHER_GROUP');
      const membership = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM group_members WHERE student_id = $1',
        [target.id],
      );
      expect(membership.rows[0]!.count).toBe(1);
    });

    it('G8: forbids non-owner members and hides the group from outsiders', async () => {
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const outsider = await createStudent(ctx.pool);
      const candidate = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member], 'Atlas');

      const byMember = await as(member).post(`/api/v1/groups/${group.id}/members`, {
        identifier: candidate.email,
      });
      const byOutsider = await as(outsider).post(`/api/v1/groups/${group.id}/members`, {
        identifier: candidate.email,
      });

      expect(byMember.status).toBe(403);
      expect(byMember.body.error.code).toBe('NOT_GROUP_OWNER');
      expect(byOutsider.status).toBe(404);
      expect(byOutsider.body.error.code).toBe('GROUP_NOT_FOUND');
    });

    it('validates the identifier length', async () => {
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const response = await as(owner).post(`/api/v1/groups/${group.id}/members`, {
        identifier: 'ab',
      });

      expect(response.status).toBe(422);
      expect(response.body.error.fields.identifier).toBe('Enter an email address or student ID.');
    });
  });

  describe('DELETE /api/v1/groups/:id/members/:studentId', () => {
    it('lets the owner remove another member and keeps their confirmations on record', async () => {
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const admin = await createAdmin(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member], 'Atlas');
      const assignment = await createAssignmentRow(ctx.pool, { createdBy: admin.id });
      await recordSubmission(ctx.pool, assignment.id, member.id);

      const response = await as(owner).delete(`/api/v1/groups/${group.id}/members/${member.id}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ removedStudentId: member.id });

      const remaining = await ctx.pool.query('SELECT 1 FROM group_members WHERE group_id = $1', [
        group.id,
      ]);
      expect(remaining.rowCount).toBe(1);

      // G13: the confirmation row is untouched; it simply stops counting for the group.
      const confirmations = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM submissions WHERE student_id = $1',
        [member.id],
      );
      expect(confirmations.rows[0]!.count).toBe(1);
    });

    it('G9: refuses to remove yourself via the member endpoint', async () => {
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const response = await as(owner).delete(`/api/v1/groups/${group.id}/members/${owner.id}`);

      expect(response.status).toBe(422);
      expect(response.body.error.code).toBe('REMOVE_SELF');
    });

    it('returns 404 MEMBER_NOT_FOUND for a student outside the group', async () => {
      const owner = await createStudent(ctx.pool);
      const outsider = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const response = await as(owner).delete(`/api/v1/groups/${group.id}/members/${outsider.id}`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('MEMBER_NOT_FOUND');
    });

    it('G8: forbids non-owner members and rejects malformed ids with 422', async () => {
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const other = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member, other], 'Atlas');

      const forbidden = await as(member).delete(`/api/v1/groups/${group.id}/members/${other.id}`);
      const malformed = await as(owner).delete(`/api/v1/groups/${group.id}/members/123`);

      expect(forbidden.status).toBe(403);
      expect(malformed.status).toBe(422);
      expect(malformed.body.error.fields).toEqual({ studentId: 'This identifier is not valid.' });
    });
  });

  describe('POST /api/v1/groups/:id/leave', () => {
    it('G10: hands ownership to the earliest joined member when the owner leaves', async () => {
      const owner = await createStudent(ctx.pool);
      const firstJoined = await createStudent(ctx.pool);
      const laterJoined = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [laterJoined, firstJoined], 'Atlas');
      await ctx.pool.query(
        `UPDATE group_members SET joined_at = CASE student_id
           WHEN $1 THEN now() - interval '3 hours'
           WHEN $2 THEN now() - interval '2 hours'
           WHEN $3 THEN now() - interval '1 hour'
         END WHERE group_id = $4`,
        [owner.id, firstJoined.id, laterJoined.id, group.id],
      );

      const response = await as(owner).post(`/api/v1/groups/${group.id}/leave`);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        left: true,
        groupDeleted: false,
        newOwnerId: firstJoined.id,
      });

      const stored = await ctx.pool.query<{ owner_id: string }>(
        'SELECT owner_id FROM groups WHERE id = $1',
        [group.id],
      );
      expect(stored.rows[0]!.owner_id).toBe(firstJoined.id);

      const me = await as(firstJoined).get('/api/v1/groups/me');
      expect(me.body.group.members.map((m: { id: string }) => m.id)).toEqual([
        firstJoined.id,
        laterJoined.id,
      ]);
      expect(me.body.group.members[0].isOwner).toBe(true);

      const oldOwner = await as(owner).get('/api/v1/groups/me');
      expect(oldOwner.body.group).toBeNull();
    });

    it('G10: keeps the group and owner when a regular member leaves', async () => {
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member], 'Atlas');

      const response = await as(member).post(`/api/v1/groups/${group.id}/leave`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        left: true,
        groupDeleted: false,
        newOwnerId: owner.id,
        releasedAssignmentCount: 0,
        releasedConfirmationCount: 0,
      });
      const stored = await ctx.pool.query<{ owner_id: string }>(
        'SELECT owner_id FROM groups WHERE id = $1',
        [group.id],
      );
      expect(stored.rows[0]!.owner_id).toBe(owner.id);
    });

    it('G11: deletes the group when the last member leaves and reports released targets', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');
      const targeted = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        target: { type: 'groups', groupIds: [group.id] },
      });
      await createAssignmentRow(ctx.pool, { createdBy: admin.id, target: { type: 'all' } });
      await recordSubmission(ctx.pool, targeted.id, owner.id);

      const response = await as(owner).post(`/api/v1/groups/${group.id}/leave`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        left: true,
        groupDeleted: true,
        newOwnerId: null,
        releasedAssignmentCount: 1,
        releasedConfirmationCount: 1,
      });
      const groups = await ctx.pool.query('SELECT 1 FROM groups WHERE id = $1', [group.id]);
      expect(groups.rowCount).toBe(0);
      const assignments = await ctx.pool.query('SELECT 1 FROM assignments WHERE id = $1', [
        targeted.id,
      ]);
      expect(assignments.rowCount).toBe(1);
    });

    it('returns 404 NOT_IN_GROUP when the requester is not a member', async () => {
      const owner = await createStudent(ctx.pool);
      const outsider = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const response = await as(outsider).post(`/api/v1/groups/${group.id}/leave`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_IN_GROUP');
    });
  });

  describe('DELETE /api/v1/groups/:id', () => {
    it('G12: deletes a targeted group, keeps the assignment, and reports releases', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member], 'Atlas');
      const otherGroup = await createGroupRow(ctx.pool, await createStudent(ctx.pool), [], 'Bravo');
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        target: { type: 'groups', groupIds: [group.id, otherGroup.id] },
      });
      await recordSubmission(ctx.pool, assignment.id, owner.id);

      const response = await as(owner).delete(`/api/v1/groups/${group.id}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        deletedGroupId: group.id,
        releasedAssignmentCount: 1,
        releasedConfirmationCount: 1,
      });

      const stored = await ctx.pool.query<{ target_type: string }>(
        'SELECT target_type FROM assignments WHERE id = $1',
        [assignment.id],
      );
      expect(stored.rows[0]!.target_type).toBe('groups');
      const targets = await ctx.pool.query<{ group_id: string }>(
        'SELECT group_id FROM assignment_groups WHERE assignment_id = $1',
        [assignment.id],
      );
      expect(targets.rows.map((row) => row.group_id)).toEqual([otherGroup.id]);

      // Confirmations survive the group; the student simply stops being eligible.
      const confirmations = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM submissions WHERE assignment_id = $1',
        [assignment.id],
      );
      expect(confirmations.rows[0]!.count).toBe(1);

      const memberAfter = await as(member).get('/api/v1/groups/me');
      expect(memberAfter.body.group).toBeNull();
    });

    it('G8: only the owner can delete; members get 403 and outsiders get 404', async () => {
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const outsider = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [member], 'Atlas');

      const byMember = await as(member).delete(`/api/v1/groups/${group.id}`);
      const byOutsider = await as(outsider).delete(`/api/v1/groups/${group.id}`);

      expect(byMember.status).toBe(403);
      expect(byMember.body.error.code).toBe('NOT_GROUP_OWNER');
      expect(byOutsider.status).toBe(404);
      expect(byOutsider.body.error.code).toBe('GROUP_NOT_FOUND');

      const stillThere = await ctx.pool.query('SELECT 1 FROM groups WHERE id = $1', [group.id]);
      expect(stillThere.rowCount).toBe(1);
    });

    it('counts only assignments that specifically target the group', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');
      await createAssignmentRow(ctx.pool, { createdBy: admin.id, target: { type: 'all' } });

      const me = await as(owner).get('/api/v1/groups/me');
      expect(me.body.group.targetedAssignmentCount).toBe(0);

      const response = await as(owner).delete(`/api/v1/groups/${group.id}`);
      expect(response.body.releasedAssignmentCount).toBe(0);
    });
  });
});
