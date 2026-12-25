import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  auth,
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

describe('course-scoped group routes', () => {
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
    const professor = await createProfessor(ctx.pool);
    const dbms = await createCourse(ctx.pool, professor.id, {
      code: 'CS301',
      title: 'Database Systems',
    });
    const web = await createCourse(ctx.pool, professor.id, {
      code: 'CS302',
      title: 'Web Engineering',
    });
    const aarav = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
    const bhavna = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
    const chirag = await createStudent(ctx.pool, { fullName: 'Chirag Patel' });
    const diya = await createStudent(ctx.pool, { fullName: 'Diya Singh' });
    const outsider = await createStudent(ctx.pool, { fullName: 'Outsider Student' });
    for (const student of [aarav, bhavna, chirag, diya]) {
      await enrollStudent(ctx.pool, dbms.id, student.id);
    }
    await enrollStudent(ctx.pool, web.id, aarav.id);
    await enrollStudent(ctx.pool, web.id, bhavna.id);
    return { professor, dbms, web, aarav, bhavna, chirag, diya, outsider };
  }

  describe('create and list', () => {
    it('creates a group inside an enrolled course with the creator as leader', async () => {
      const s = await setup();
      const response = await as(s.aarav).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: '  Atlas  ',
      });
      expect(response.status).toBe(201);
      expect(response.body.group).toMatchObject({
        name: 'Atlas',
        courseId: s.dbms.id,
        course: { id: s.dbms.id, code: 'CS301', title: 'Database Systems' },
        leaderId: s.aarav.id,
        leaderName: 'Aarav Nair',
      });
      expect(response.body.group.members).toEqual([
        expect.objectContaining({ id: s.aarav.id, isLeader: true, fullName: 'Aarav Nair' }),
      ]);
    });

    it('allows one group per student per course but groups in different courses', async () => {
      const s = await setup();
      const dbmsGroup = await as(s.aarav).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: 'Atlas',
      });
      expect(dbmsGroup.status).toBe(201);

      const duplicate = await as(s.aarav).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: 'Another',
      });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('ALREADY_IN_GROUP');

      const webGroup = await as(s.aarav).post('/api/v1/groups', {
        courseId: s.web.id,
        name: 'Atlas Web',
      });
      expect(webGroup.status).toBe(201);

      const mine = await as(s.aarav).get('/api/v1/groups/me');
      expect(mine.status).toBe(200);
      expect(mine.body.groups.map((group: { name: string }) => group.name)).toEqual([
        'Atlas',
        'Atlas Web',
      ]);

      const filtered = await as(s.aarav).get(`/api/v1/groups/me?courseId=${s.web.id}`);
      expect(filtered.body.groups.map((group: { name: string }) => group.name)).toEqual([
        'Atlas Web',
      ]);
    });

    it('enforces unique group names per course, case-insensitively', async () => {
      const s = await setup();
      await as(s.aarav).post('/api/v1/groups', { courseId: s.dbms.id, name: 'Atlas' });
      const sameCourse = await as(s.bhavna).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: 'atlas',
      });
      expect(sameCourse.status).toBe(409);
      expect(sameCourse.body.error.code).toBe('GROUP_NAME_TAKEN');

      const otherCourse = await as(s.aarav).post('/api/v1/groups', {
        courseId: s.web.id,
        name: 'Atlas',
      });
      expect(otherCourse.status).toBe(201);
    });

    it('rejects creating a group in a course the student is not enrolled in', async () => {
      const s = await setup();
      const response = await as(s.outsider).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: 'Intruders',
      });
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('COURSE_NOT_FOUND');
    });

    it('validates the request body and blocks professors', async () => {
      const s = await setup();
      const missingCourse = await as(s.aarav).post('/api/v1/groups', { name: 'Atlas' });
      expect(missingCourse.status).toBe(422);
      const professor = await as(s.professor).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: 'Atlas',
      });
      expect(professor.status).toBe(403);
    });
  });

  describe('leadership permissions', () => {
    it('lets only the leader rename, add members, remove members and delete', async () => {
      const s = await setup();
      const created = await as(s.aarav).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: 'Atlas',
      });
      const groupId = created.body.group.id;

      const added = await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, {
        identifier: s.bhavna.email,
      });
      expect(added.status).toBe(201);
      expect(added.body.member).toMatchObject({ id: s.bhavna.id, fullName: 'Bhavna Rao' });

      for (const response of [
        await as(s.bhavna).patch(`/api/v1/groups/${groupId}`, { name: 'Renamed' }),
        await as(s.bhavna).post(`/api/v1/groups/${groupId}/members`, {
          identifier: s.chirag.email,
        }),
        await as(s.bhavna).delete(`/api/v1/groups/${groupId}/members/${s.aarav.id}`),
        await as(s.bhavna).delete(`/api/v1/groups/${groupId}`),
      ]) {
        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('NOT_GROUP_LEADER');
      }

      const renamed = await as(s.aarav).patch(`/api/v1/groups/${groupId}`, { name: 'Atlas Core' });
      expect(renamed.status).toBe(200);
      expect(renamed.body.group.name).toBe('Atlas Core');

      const removeSelf = await as(s.aarav).delete(
        `/api/v1/groups/${groupId}/members/${s.aarav.id}`,
      );
      expect(removeSelf.status).toBe(422);
      expect(removeSelf.body.error.code).toBe('REMOVE_SELF');

      const removed = await as(s.aarav).delete(`/api/v1/groups/${groupId}/members/${s.bhavna.id}`);
      expect(removed.status).toBe(200);
      expect(removed.body).toEqual({ removedStudentId: s.bhavna.id });

      const deleted = await as(s.aarav).delete(`/api/v1/groups/${groupId}`);
      expect(deleted.status).toBe(200);
      expect(deleted.body).toEqual({ deletedGroupId: groupId });
      expect((await as(s.aarav).get('/api/v1/groups/me')).body.groups).toEqual([]);
    });

    it('returns 404 to non-members so group ids cannot be probed', async () => {
      const s = await setup();
      const group = await createGroupRow(ctx.pool, s.dbms.id, s.aarav, [], 'Atlas');
      const response = await as(s.chirag).patch(`/api/v1/groups/${group.id}`, { name: 'Hijack' });
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('GROUP_NOT_FOUND');
    });
  });

  describe('membership rules', () => {
    it('only adds students enrolled in the same course and not already grouped there', async () => {
      const s = await setup();
      const atlas = await as(s.aarav).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: 'Atlas',
      });
      const groupId = atlas.body.group.id;
      await as(s.diya).post('/api/v1/groups', { courseId: s.dbms.id, name: 'Bravo' });

      const outsider = await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, {
        identifier: s.outsider.email,
      });
      expect(outsider.status).toBe(409);
      expect(outsider.body.error.code).toBe('NOT_ENROLLED');

      const inAnother = await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, {
        identifier: s.diya.email,
      });
      expect(inAnother.status).toBe(409);
      expect(inAnother.body.error.code).toBe('STUDENT_IN_ANOTHER_GROUP');

      const self = await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, {
        identifier: s.aarav.email,
      });
      expect(self.status).toBe(409);
      expect(self.body.error.code).toBe('SELF_ADD');

      const byCode = await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, {
        identifier: s.chirag.studentCode,
      });
      expect(byCode.status).toBe(201);

      const duplicate = await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, {
        identifier: s.chirag.email,
      });
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('ALREADY_IN_GROUP');

      const unknown = await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, {
        identifier: 'nobody@college.test',
      });
      expect(unknown.status).toBe(404);
      expect(unknown.body.error.code).toBe('STUDENT_NOT_FOUND');
    });

    it('lets a member leave and hands leadership to the longest-standing member when the leader leaves', async () => {
      const s = await setup();
      const created = await as(s.aarav).post('/api/v1/groups', {
        courseId: s.dbms.id,
        name: 'Atlas',
      });
      const groupId = created.body.group.id;
      await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, { identifier: s.bhavna.email });
      await as(s.aarav).post(`/api/v1/groups/${groupId}/members`, { identifier: s.chirag.email });

      const memberLeave = await as(s.bhavna).post(`/api/v1/groups/${groupId}/leave`);
      expect(memberLeave.status).toBe(200);
      expect(memberLeave.body).toEqual({
        left: true,
        groupDeleted: false,
        newLeaderId: s.aarav.id,
      });

      const leaderLeave = await as(s.aarav).post(`/api/v1/groups/${groupId}/leave`);
      expect(leaderLeave.status).toBe(200);
      expect(leaderLeave.body).toEqual({
        left: true,
        groupDeleted: false,
        newLeaderId: s.chirag.id,
      });

      const chiragGroups = await as(s.chirag).get('/api/v1/groups/me');
      expect(chiragGroups.body.groups[0]).toMatchObject({
        id: groupId,
        leaderId: s.chirag.id,
        leaderName: 'Chirag Patel',
      });
      expect(chiragGroups.body.groups[0].members).toEqual([
        expect.objectContaining({ id: s.chirag.id, isLeader: true }),
      ]);

      // The new leader can now manage the group.
      const rename = await as(s.chirag).patch(`/api/v1/groups/${groupId}`, { name: 'Atlas Solo' });
      expect(rename.status).toBe(200);

      const lastLeave = await as(s.chirag).post(`/api/v1/groups/${groupId}/leave`);
      expect(lastLeave.status).toBe(200);
      expect(lastLeave.body).toEqual({ left: true, groupDeleted: true, newLeaderId: null });
      expect((await as(s.chirag).get('/api/v1/groups/me')).body.groups).toEqual([]);
    });

    it('rejects leaving a group you are not in', async () => {
      const s = await setup();
      const group = await createGroupRow(ctx.pool, s.dbms.id, s.aarav, [], 'Atlas');
      const response = await as(s.chirag).post(`/api/v1/groups/${group.id}/leave`);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('NOT_IN_GROUP');
    });
  });
});
