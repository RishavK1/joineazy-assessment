import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const isoAgo = (ms: number): Date => new Date(Date.now() - ms);

describe('analytics routes', () => {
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

  /**
   * Fixture with hand-computed expected numbers:
   *
   * Students: Aarav Nair (Atlas owner), Bhavna Rao (Atlas), Chirag Patel (Bravo owner),
   *           Diya Singh (no group), Eshan Gupta (no group).
   *
   * A1 Closed all   (-1 day)  : Aarav on time, Chirag late; Bhavna, Diya, Eshan overdue pending.
   * A2 Due soon all (+24 h)   : Aarav, Diya confirmed; Bhavna, Chirag, Eshan pending.
   * A3 Atlas (+47 h)          : Aarav confirmed; Bhavna pending.
   * A4 Bravo (+49 h)          : Chirag pending (outside the 48 hour window).
   * A5 Far all (+10 days)     : nobody confirmed.
   */
  async function seedKnownScenario() {
    const admin = await createAdmin(ctx.pool, {
      fullName: 'Dr. Meera Krishnan',
      email: 'professor@college.test',
    });
    const aarav = await createStudent(ctx.pool, {
      fullName: 'Aarav Nair',
      email: 'aarav.nair@college.test',
      studentCode: '2023UCS1001',
    });
    const bhavna = await createStudent(ctx.pool, {
      fullName: 'Bhavna Rao',
      email: 'bhavna.rao@college.test',
      studentCode: '2023UCS1002',
    });
    const chirag = await createStudent(ctx.pool, {
      fullName: 'Chirag Patel',
      email: 'chirag.patel@college.test',
      studentCode: '2023UCS1003',
    });
    const diya = await createStudent(ctx.pool, {
      fullName: 'Diya Singh',
      email: 'diya.singh@college.test',
      studentCode: '2023UCS1004',
    });
    const eshan = await createStudent(ctx.pool, {
      fullName: 'Eshan Gupta',
      email: 'eshan.gupta@college.test',
      studentCode: '2023UCS1005',
    });

    const atlas = await createGroupRow(ctx.pool, aarav, [bhavna], 'Atlas');
    const bravo = await createGroupRow(ctx.pool, chirag, [], 'Bravo');

    const a1 = await createAssignmentRow(ctx.pool, {
      createdBy: admin.id,
      title: 'Closed all',
      dueDate: isoAgo(DAY),
    });
    const a2 = await createAssignmentRow(ctx.pool, {
      createdBy: admin.id,
      title: 'Due soon all',
      dueDate: new Date(Date.now() + 24 * HOUR),
    });
    const a3 = await createAssignmentRow(ctx.pool, {
      createdBy: admin.id,
      title: 'Atlas only soon',
      dueDate: new Date(Date.now() + 47 * HOUR),
      target: { type: 'groups', groupIds: [atlas.id] },
    });
    const a4 = await createAssignmentRow(ctx.pool, {
      createdBy: admin.id,
      title: 'Bravo far',
      dueDate: new Date(Date.now() + 49 * HOUR),
      target: { type: 'groups', groupIds: [bravo.id] },
    });
    const a5 = await createAssignmentRow(ctx.pool, {
      createdBy: admin.id,
      title: 'Far all',
      dueDate: new Date(Date.now() + 10 * DAY),
    });

    // Fixed instants so assertions can compare the exact ISO strings.
    const times = {
      a1Early: isoAgo(2 * DAY),
      a1Late: isoAgo(HOUR),
      a2Aarav: isoAgo(3 * HOUR),
      a2Diya: isoAgo(2 * HOUR),
      a3Aarav: isoAgo(30 * MINUTE),
    };
    await recordSubmission(ctx.pool, a1.id, aarav.id, times.a1Early);
    await recordSubmission(ctx.pool, a1.id, chirag.id, times.a1Late);
    await recordSubmission(ctx.pool, a2.id, aarav.id, times.a2Aarav);
    await recordSubmission(ctx.pool, a2.id, diya.id, times.a2Diya);
    await recordSubmission(ctx.pool, a3.id, aarav.id, times.a3Aarav);

    return { admin, aarav, bhavna, chirag, diya, eshan, atlas, bravo, a1, a2, a3, a4, a5, times };
  }

  describe('GET /api/v1/admin/overview', () => {
    it('returns the known counts, completion, due soon list, attention groups and recent confirmations', async () => {
      const s = await seedKnownScenario();

      const response = await as(s.admin).get('/api/v1/admin/overview');

      expect(response.status).toBe(200);
      expect(response.body.counts).toEqual({
        students: 5,
        groups: 2,
        assignments: 5,
        activeAssignments: 4,
      });
      expect(response.body.completion).toEqual({ confirmed: 5, expected: 18, pct: 28 });
      expect(response.body.dueSoon).toEqual([
        {
          id: s.a2.id,
          title: 'Due soon all',
          dueDate: s.a2.dueDate.toISOString(),
          pendingCount: 3,
          eligibleCount: 5,
        },
        {
          id: s.a3.id,
          title: 'Atlas only soon',
          dueDate: s.a3.dueDate.toISOString(),
          pendingCount: 1,
          eligibleCount: 2,
        },
      ]);
      expect(response.body.attentionGroups).toEqual([
        { id: s.atlas.id, name: 'Atlas', memberCount: 2, pendingCount: 3, overduePendingCount: 1 },
        { id: s.bravo.id, name: 'Bravo', memberCount: 1, pendingCount: 1, overduePendingCount: 0 },
      ]);
      expect(
        response.body.recentConfirmations.map(
          (row: {
            studentName: string;
            assignmentTitle: string;
            timeliness: string;
            confirmedAt: string;
          }) => [row.studentName, row.assignmentTitle, row.timeliness, row.confirmedAt],
        ),
      ).toEqual([
        ['Aarav Nair', 'Atlas only soon', 'on_time', s.times.a3Aarav.toISOString()],
        ['Chirag Patel', 'Closed all', 'late', s.times.a1Late.toISOString()],
        ['Diya Singh', 'Due soon all', 'on_time', s.times.a2Diya.toISOString()],
        ['Aarav Nair', 'Due soon all', 'on_time', s.times.a2Aarav.toISOString()],
        ['Aarav Nair', 'Closed all', 'on_time', s.times.a1Early.toISOString()],
      ]);
      expect(response.body.recentConfirmations[0]).toMatchObject({
        submissionId: expect.any(String),
        assignmentId: s.a3.id,
      });
    });

    it('returns zeros and empty lists on an empty database', async () => {
      const admin = await createAdmin(ctx.pool);

      const response = await as(admin).get('/api/v1/admin/overview');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        counts: { students: 0, groups: 0, assignments: 0, activeAssignments: 0 },
        completion: { confirmed: 0, expected: 0, pct: 0 },
        dueSoon: [],
        attentionGroups: [],
        recentConfirmations: [],
      });
    });

    it('places the 48 hour window boundary: due in 47h is included, due in 49h is not', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Inside window',
        dueDate: new Date(Date.now() + 47 * HOUR),
        target: { type: 'groups', groupIds: [group.id] },
      });
      await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Outside window',
        dueDate: new Date(Date.now() + 49 * HOUR),
        target: { type: 'groups', groupIds: [group.id] },
      });
      await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Closed',
        dueDate: isoAgo(HOUR),
        target: { type: 'groups', groupIds: [group.id] },
      });

      const response = await as(admin).get('/api/v1/admin/overview');

      expect(response.body.dueSoon.map((a: { title: string }) => a.title)).toEqual([
        'Inside window',
      ]);
      expect(response.body.attentionGroups).toEqual([
        { id: group.id, name: 'Atlas', memberCount: 1, pendingCount: 2, overduePendingCount: 1 },
      ]);
    });

    it('caps attention groups at five, ordered by overdue then total pending', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const overdue = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: isoAgo(HOUR),
      });
      void overdue;
      const soon = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: new Date(Date.now() + 10 * HOUR),
      });

      const groups = [];
      for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot']) {
        const student = await createStudent(ctx.pool);
        groups.push(await createGroupRow(ctx.pool, student, [], name));
      }
      // Alpha gets a second member, Charlie gets two more, so both have more pending work.
      const alphaSecond = await createStudent(ctx.pool);
      await ctx.pool.query('INSERT INTO group_members (group_id, student_id) VALUES ($1, $2)', [
        groups[0]!.id,
        alphaSecond.id,
      ]);
      const charlieSecond = await createStudent(ctx.pool);
      const charlieThird = await createStudent(ctx.pool);
      for (const extra of [charlieSecond, charlieThird]) {
        await ctx.pool.query('INSERT INTO group_members (group_id, student_id) VALUES ($1, $2)', [
          groups[2]!.id,
          extra.id,
        ]);
      }
      // Bravo, Delta, Echo and Foxtrot each confirm the soon task, leaving one overdue item pending.
      await recordSubmission(ctx.pool, soon.id, groups[1]!.ownerId);
      await recordSubmission(ctx.pool, soon.id, groups[3]!.ownerId);
      await recordSubmission(ctx.pool, soon.id, groups[4]!.ownerId);
      await recordSubmission(ctx.pool, soon.id, groups[5]!.ownerId);
      void owner;

      const response = await as(admin).get('/api/v1/admin/overview');

      const attention = response.body.attentionGroups;
      // Charlie: 3 members * 2 assignments = 6 pending, 3 overdue. Alpha: 2 members * 2 = 4 pending, 2 overdue.
      // Bravo, Delta, Echo and Foxtrot tie on 1 overdue pending each; the name tie-break and limit 5
      // keep Bravo, Delta and Echo and drop Foxtrot.
      expect(attention.map((group: { name: string }) => group.name)).toEqual([
        'Charlie',
        'Alpha',
        'Bravo',
        'Delta',
        'Echo',
      ]);
      expect(attention[0]).toMatchObject({
        name: 'Charlie',
        pendingCount: 6,
        overduePendingCount: 3,
      });
      expect(attention[1]).toMatchObject({
        name: 'Alpha',
        pendingCount: 4,
        overduePendingCount: 2,
      });
    });

    it('returns only the six most recent confirmations', async () => {
      const admin = await createAdmin(ctx.pool);
      const assignment = await createAssignmentRow(ctx.pool, { createdBy: admin.id });
      for (let index = 0; index < 8; index += 1) {
        const student = await createStudent(ctx.pool, {
          fullName: `Student ${String(index).padStart(2, '0')}`,
        });
        await recordSubmission(ctx.pool, assignment.id, student.id, isoAgo((8 - index) * MINUTE));
      }

      const response = await as(admin).get('/api/v1/admin/overview');

      expect(response.body.recentConfirmations).toHaveLength(6);
      expect(
        response.body.recentConfirmations.map((row: { studentName: string }) => row.studentName),
      ).toEqual([
        'Student 07',
        'Student 06',
        'Student 05',
        'Student 04',
        'Student 03',
        'Student 02',
      ]);
    });

    it('forbids students and requires authentication', async () => {
      const student = await createStudent(ctx.pool);

      const forbidden = await as(student).get('/api/v1/admin/overview');
      const anonymous = await request(ctx.app).get('/api/v1/admin/overview');

      expect(forbidden.status).toBe(403);
      expect(forbidden.body.error.code).toBe('FORBIDDEN');
      expect(anonymous.status).toBe(401);
    });
  });

  describe('GET /api/v1/admin/groups', () => {
    it('returns each group with expected, confirmed, pending and overdue numbers', async () => {
      const s = await seedKnownScenario();

      const response = await as(s.admin).get('/api/v1/admin/groups');

      expect(response.status).toBe(200);
      expect(response.body.groups).toEqual([
        {
          id: s.atlas.id,
          name: 'Atlas',
          ownerName: 'Aarav Nair',
          memberCount: 2,
          createdAt: expect.any(String),
          targetedAssignmentCount: 1,
          expectedConfirmations: 8,
          confirmedCount: 3,
          pendingCount: 5,
          overduePendingCount: 1,
          completionPct: 38,
          members: [
            {
              id: s.aarav.id,
              fullName: 'Aarav Nair',
              email: 'aarav.nair@college.test',
              studentCode: '2023UCS1001',
            },
            {
              id: s.bhavna.id,
              fullName: 'Bhavna Rao',
              email: 'bhavna.rao@college.test',
              studentCode: '2023UCS1002',
            },
          ],
        },
        {
          id: s.bravo.id,
          name: 'Bravo',
          ownerName: 'Chirag Patel',
          memberCount: 1,
          createdAt: expect.any(String),
          targetedAssignmentCount: 1,
          expectedConfirmations: 4,
          confirmedCount: 1,
          pendingCount: 3,
          overduePendingCount: 0,
          completionPct: 25,
          members: [
            {
              id: s.chirag.id,
              fullName: 'Chirag Patel',
              email: 'chirag.patel@college.test',
              studentCode: '2023UCS1003',
            },
          ],
        },
      ]);
    });

    it('keeps a group in the list after its targeted assignment loses all eligible students', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        target: { type: 'groups', groupIds: [group.id] },
      });
      void assignment;

      const response = await as(admin).get('/api/v1/admin/groups');

      expect(response.body.groups).toEqual([
        expect.objectContaining({
          id: group.id,
          name: 'Atlas',
          memberCount: 1,
          targetedAssignmentCount: 1,
          expectedConfirmations: 1,
          confirmedCount: 0,
          pendingCount: 1,
          overduePendingCount: 0,
          completionPct: 0,
        }),
      ]);
    });

    it('returns an empty list and forbids students', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool);

      const empty = await as(admin).get('/api/v1/admin/groups');
      const forbidden = await as(student).get('/api/v1/admin/groups');

      expect(empty.body).toEqual({ groups: [] });
      expect(forbidden.status).toBe(403);
    });
  });

  describe('GET /api/v1/admin/students', () => {
    it('lists every student sorted by name with eligible, confirmed and status values', async () => {
      const s = await seedKnownScenario();

      const response = await as(s.admin).get('/api/v1/admin/students');

      expect(response.status).toBe(200);
      expect(response.body.meta).toEqual({ page: 1, limit: 20, total: 5, totalPages: 1 });
      expect(response.body.data).toEqual([
        {
          id: s.aarav.id,
          fullName: 'Aarav Nair',
          studentCode: '2023UCS1001',
          email: 'aarav.nair@college.test',
          groupId: s.atlas.id,
          groupName: 'Atlas',
          eligibleCount: 4,
          confirmedCount: 3,
          completionPct: 75,
          status: 'in_progress',
        },
        {
          id: s.bhavna.id,
          fullName: 'Bhavna Rao',
          studentCode: '2023UCS1002',
          email: 'bhavna.rao@college.test',
          groupId: s.atlas.id,
          groupName: 'Atlas',
          eligibleCount: 4,
          confirmedCount: 0,
          completionPct: 0,
          status: 'not_started',
        },
        {
          id: s.chirag.id,
          fullName: 'Chirag Patel',
          studentCode: '2023UCS1003',
          email: 'chirag.patel@college.test',
          groupId: s.bravo.id,
          groupName: 'Bravo',
          eligibleCount: 4,
          confirmedCount: 1,
          completionPct: 25,
          status: 'in_progress',
        },
        {
          id: s.diya.id,
          fullName: 'Diya Singh',
          studentCode: '2023UCS1004',
          email: 'diya.singh@college.test',
          groupId: null,
          groupName: null,
          eligibleCount: 3,
          confirmedCount: 1,
          completionPct: 33,
          status: 'in_progress',
        },
        {
          id: s.eshan.id,
          fullName: 'Eshan Gupta',
          studentCode: '2023UCS1005',
          email: 'eshan.gupta@college.test',
          groupId: null,
          groupName: null,
          eligibleCount: 3,
          confirmedCount: 0,
          completionPct: 0,
          status: 'not_started',
        },
      ]);
    });

    it('filters by search across name, email and student ID, ignoring case', async () => {
      const s = await seedKnownScenario();

      const byName = await as(s.admin).get('/api/v1/admin/students?search=RAO');
      const byEmail = await as(s.admin).get(
        '/api/v1/admin/students?search=chirag.patel%40college.test',
      );
      const byCode = await as(s.admin).get('/api/v1/admin/students?search=ucs1004');
      const trimmed = await as(s.admin).get('/api/v1/admin/students?search=%20%20aarav%20%20');
      const none = await as(s.admin).get('/api/v1/admin/students?search=nobody');
      const empty = await as(s.admin).get('/api/v1/admin/students?search=');

      const names = (response: request.Response) =>
        response.body.data.map((row: { fullName: string }) => row.fullName);
      expect(names(byName)).toEqual(['Bhavna Rao']);
      expect(names(byEmail)).toEqual(['Chirag Patel']);
      expect(names(byCode)).toEqual(['Diya Singh']);
      expect(names(trimmed)).toEqual(['Aarav Nair']);
      expect(none.body.data).toEqual([]);
      expect(none.body.meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
      expect(names(empty)).toHaveLength(5);
    });

    it('treats LIKE wildcards in search as literal characters', async () => {
      const admin = await createAdmin(ctx.pool);
      await createStudent(ctx.pool, { fullName: 'Percent Person', email: 'percent@college.test' });
      await createStudent(ctx.pool, { fullName: 'Plain Person', email: 'plain@college.test' });

      const percent = await as(admin).get('/api/v1/admin/students?search=%25');
      const underscore = await as(admin).get('/api/v1/admin/students?search=_');
      const normal = await as(admin).get('/api/v1/admin/students?search=person');

      expect(percent.body.data).toEqual([]);
      expect(underscore.body.data).toEqual([]);
      expect(normal.body.data).toHaveLength(2);
    });

    it('filters by group id and by students without a group', async () => {
      const s = await seedKnownScenario();

      const atlas = await as(s.admin).get(`/api/v1/admin/students?groupId=${s.atlas.id}`);
      const none = await as(s.admin).get('/api/v1/admin/students?groupId=none');

      expect(atlas.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Aarav Nair',
        'Bhavna Rao',
      ]);
      expect(atlas.body.meta.total).toBe(2);
      expect(none.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Diya Singh',
        'Eshan Gupta',
      ]);
    });

    it('filters by each status value including complete', async () => {
      const s = await seedKnownScenario();
      const extra = await createStudent(ctx.pool, {
        fullName: 'Farah Khan',
        email: 'farah.khan@college.test',
        studentCode: '2023UCS1006',
      });
      // Farah is ungrouped; give her a fresh scenario where every eligible assignment is confirmed.
      await ctx.pool.query('DELETE FROM submissions');
      const all = await ctx.pool.query<{ id: string }>('SELECT id FROM assignments');
      for (const row of all.rows) {
        await recordSubmission(ctx.pool, row.id, extra.id);
        await recordSubmission(ctx.pool, row.id, s.aarav.id);
        await recordSubmission(ctx.pool, row.id, s.chirag.id);
      }

      const complete = await as(s.admin).get('/api/v1/admin/students?status=complete');
      const notStarted = await as(s.admin).get('/api/v1/admin/students?status=not_started');
      const inProgress = await as(s.admin).get('/api/v1/admin/students?status=in_progress');
      const noAssignments = await as(s.admin).get('/api/v1/admin/students?status=no_assignments');
      const noAssignmentsWithGroup = await as(s.admin).get(
        `/api/v1/admin/students?status=no_assignments&groupId=${s.atlas.id}`,
      );

      const names = (response: request.Response) =>
        response.body.data.map((row: { fullName: string }) => row.fullName);
      // Aarav, Chirag and Farah confirmed every assignment they are eligible for.
      expect(names(complete)).toEqual(['Aarav Nair', 'Chirag Patel', 'Farah Khan']);
      expect(complete.body.data[2]).toMatchObject({
        fullName: 'Farah Khan',
        eligibleCount: 3,
        confirmedCount: 3,
        completionPct: 100,
        status: 'complete',
      });
      expect(names(notStarted)).toEqual(['Bhavna Rao', 'Diya Singh', 'Eshan Gupta']);
      expect(names(inProgress)).toEqual([]);
      expect(noAssignments.body.data).toEqual([]);
      expect(noAssignmentsWithGroup.body.data).toEqual([]);
    });

    it('labels students with no eligible assignments as no_assignments', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool, { fullName: 'Idle Student' });

      const response = await as(admin).get('/api/v1/admin/students?status=no_assignments');

      expect(response.body.data).toEqual([
        expect.objectContaining({
          id: student.id,
          fullName: 'Idle Student',
          eligibleCount: 0,
          confirmedCount: 0,
          completionPct: 0,
          status: 'no_assignments',
        }),
      ]);
    });

    it('paginates while keeping the filtered total', async () => {
      const s = await seedKnownScenario();

      const second = await as(s.admin).get('/api/v1/admin/students?limit=2&page=2');
      const third = await as(s.admin).get('/api/v1/admin/students?limit=2&page=3');
      const beyond = await as(s.admin).get('/api/v1/admin/students?limit=2&page=4');

      expect(second.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Chirag Patel',
        'Diya Singh',
      ]);
      expect(second.body.meta).toEqual({ page: 2, limit: 2, total: 5, totalPages: 3 });
      expect(third.body.data.map((row: { fullName: string }) => row.fullName)).toEqual([
        'Eshan Gupta',
      ]);
      expect(beyond.body.data).toEqual([]);
      expect(beyond.body.meta).toEqual({ page: 4, limit: 2, total: 5, totalPages: 3 });

      const maxLimit = await as(s.admin).get('/api/v1/admin/students?limit=50');
      expect(maxLimit.status).toBe(200);
      expect(maxLimit.body.meta.limit).toBe(50);
    });

    it('validates query parameters and forbids students', async () => {
      const s = await seedKnownScenario();

      const cases: Array<[string, string, string]> = [
        ['page=0', 'page', 'Enter a page number of 1 or more.'],
        ['page=abc', 'page', 'Enter a page number of 1 or more.'],
        ['page=1.5', 'page', 'Enter a page number of 1 or more.'],
        ['limit=0', 'limit', 'Choose a page size from 1 to 50.'],
        ['limit=51', 'limit', 'Choose a page size from 1 to 50.'],
        ['status=unknown', 'status', 'Choose a valid student status.'],
        ['groupId=not-a-uuid', 'groupId', 'Choose a group or no group.'],
        [`search=${'a'.repeat(101)}`, 'search', 'Search with 100 characters or fewer.'],
      ];

      for (const [queryString, field, message] of cases) {
        const response = await as(s.admin).get(`/api/v1/admin/students?${queryString}`);
        expect(response.status, queryString).toBe(422);
        expect(response.body.error.fields[field], queryString).toBe(message);
      }

      const forbidden = await as(s.aarav).get('/api/v1/admin/students');
      expect(forbidden.status).toBe(403);
      expect(forbidden.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('GET /api/v1/admin/students/:id', () => {
    it('returns a student profile and eligible assignments with derived status', async () => {
      const s = await seedKnownScenario();

      const aarav = await as(s.admin).get(`/api/v1/admin/students/${s.aarav.id}`);
      const chirag = await as(s.admin).get(`/api/v1/admin/students/${s.chirag.id}`);
      const bhavna = await as(s.admin).get(`/api/v1/admin/students/${s.bhavna.id}`);

      expect(aarav.status).toBe(200);
      expect(aarav.body.student).toMatchObject({
        id: s.aarav.id,
        fullName: 'Aarav Nair',
        email: 'aarav.nair@college.test',
        studentCode: '2023UCS1001',
        createdAt: expect.any(String),
        group: { id: s.atlas.id, name: 'Atlas' },
        eligibleCount: 4,
        confirmedCount: 3,
        completionPct: 75,
      });
      expect(
        aarav.body.assignments.map(
          (item: {
            title: string;
            state: string;
            targetType: string;
            status: string;
            timeliness: string | null;
          }) => [item.title, item.state, item.targetType, item.status, item.timeliness],
        ),
      ).toEqual([
        ['Closed all', 'closed', 'all', 'confirmed', 'on_time'],
        ['Due soon all', 'active', 'all', 'confirmed', 'on_time'],
        ['Atlas only soon', 'active', 'groups', 'confirmed', 'on_time'],
        ['Far all', 'active', 'all', 'pending', null],
      ]);
      expect(aarav.body.assignments[0]).toMatchObject({
        id: s.a1.id,
        dueDate: s.a1.dueDate.toISOString(),
        confirmedAt: expect.any(String),
      });

      expect(
        chirag.body.assignments.map((item: { title: string; status: string }) => [
          item.title,
          item.status,
        ]),
      ).toEqual([
        ['Closed all', 'confirmed_late'],
        ['Due soon all', 'pending'],
        ['Bravo far', 'pending'],
        ['Far all', 'pending'],
      ]);
      expect(chirag.body.assignments[0].timeliness).toBe('late');
      expect(chirag.body.student.group).toEqual({ id: s.bravo.id, name: 'Bravo' });

      expect(bhavna.body.student).toMatchObject({
        group: { id: s.atlas.id, name: 'Atlas' },
        eligibleCount: 4,
        confirmedCount: 0,
        completionPct: 0,
      });
      expect(
        bhavna.body.assignments.map((item: { title: string; status: string }) => [
          item.title,
          item.status,
        ]),
      ).toEqual([
        ['Closed all', 'overdue'],
        ['Due soon all', 'pending'],
        ['Atlas only soon', 'pending'],
        ['Far all', 'pending'],
      ]);
    });

    it('shows no group and no assignments for an ungrouped student with only group tasks', async () => {
      const admin = await createAdmin(ctx.pool);
      const loner = await createStudent(ctx.pool, { fullName: 'Lone Learner' });
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');
      await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        target: { type: 'groups', groupIds: [group.id] },
      });

      const response = await as(admin).get(`/api/v1/admin/students/${loner.id}`);

      expect(response.status).toBe(200);
      expect(response.body.student).toMatchObject({
        group: null,
        eligibleCount: 0,
        confirmedCount: 0,
        completionPct: 0,
      });
      expect(response.body.assignments).toEqual([]);
    });

    it('uses the database clock for assignment state and status', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool, { fullName: 'Clock Student' });
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: new Date(Date.now() + 30 * MINUTE),
      });

      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + HOUR });
      try {
        const response = await as(admin).get(`/api/v1/admin/students/${student.id}`);

        expect(response.status).toBe(200);
        expect(response.body.assignments).toEqual([
          expect.objectContaining({
            id: assignment.id,
            state: 'active',
            status: 'pending',
            confirmedAt: null,
          }),
        ]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('returns 404 for a missing user, a professor id, and 422 for a malformed id', async () => {
      const s = await seedKnownScenario();

      const missing = await as(s.admin).get(
        '/api/v1/admin/students/2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11',
      );
      const professor = await as(s.admin).get(`/api/v1/admin/students/${s.admin.id}`);
      const malformed = await as(s.admin).get('/api/v1/admin/students/123');

      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('STUDENT_NOT_FOUND');
      expect(professor.status).toBe(404);
      expect(professor.body.error.code).toBe('STUDENT_NOT_FOUND');
      expect(malformed.status).toBe(422);
      expect(malformed.body.error.fields.id).toBe('This identifier is not valid.');
    });

    it('forbids students from reading another student detail', async () => {
      const s = await seedKnownScenario();

      const own = await as(s.aarav).get(`/api/v1/admin/students/${s.aarav.id}`);
      const other = await as(s.aarav).get(`/api/v1/admin/students/${s.bhavna.id}`);

      expect(own.status).toBe(403);
      expect(other.status).toBe(403);
    });
  });
});
