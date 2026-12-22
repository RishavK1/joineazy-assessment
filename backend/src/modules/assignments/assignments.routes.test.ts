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
import type { AdminAssignmentDetail } from './assignments.repository.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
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

  const payload = (overrides: Record<string, unknown> = {}) => ({
    title: 'Database design report',
    description: 'Normalise the schema and upload the PDF to OneDrive.',
    dueDate: futureIso(3 * DAY),
    onedriveLink: 'https://1drv.ms/f/s!demo-submission-link',
    target: { type: 'all' as const },
    ...overrides,
  });

  async function createViaApi(admin: TestUser, overrides: Record<string, unknown> = {}) {
    const response = await as(admin).post('/api/v1/assignments', payload(overrides));
    expect(response.status).toBe(201);
    return response.body.assignment as AdminAssignmentDetail;
  }

  describe('POST /api/v1/assignments', () => {
    it('creates an assignment for all students, including students without a group', async () => {
      const admin = await createAdmin(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
      const atlasMember = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
      const ungrouped = await createStudent(ctx.pool, { fullName: 'Chirag Patel' });
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [atlasMember], 'Atlas');

      const response = await as(admin).post('/api/v1/assignments', payload());

      expect(response.status).toBe(201);
      const assignment = response.body.assignment;
      expect(assignment).toMatchObject({
        title: 'Database design report',
        description: 'Normalise the schema and upload the PDF to OneDrive.',
        onedriveLink: 'https://1drv.ms/f/s!demo-submission-link',
        state: 'active',
        targetType: 'all',
        targets: { type: 'all', groups: [] },
        groupConfirmations: [],
        totalConfirmationCount: 0,
        summary: {
          eligibleCount: 3,
          confirmedCount: 0,
          pendingCount: 3,
          lateCount: 0,
          overduePendingCount: 0,
          completionPct: 0,
        },
      });
      expect(assignment.byGroup).toEqual([
        {
          groupId: atlas.id,
          name: 'Atlas',
          memberCount: 2,
          eligibleCount: 2,
          confirmedCount: 0,
          completionPct: 0,
          status: 'not_started',
        },
      ]);
      expect(assignment.byStudent.map((s: { id: string }) => s.id)).toEqual([
        atlasOwner.id,
        atlasMember.id,
        ungrouped.id,
      ]);
      expect(assignment.byStudent[2]).toMatchObject({
        id: ungrouped.id,
        groupId: null,
        groupName: null,
        status: 'pending',
        confirmedAt: null,
        timeliness: null,
      });
    });

    it('creates an assignment for specific groups only', async () => {
      const admin = await createAdmin(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
      const atlasMember = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
      const bravoOwner = await createStudent(ctx.pool, { fullName: 'Diya Singh' });
      const ungrouped = await createStudent(ctx.pool, { fullName: 'Eshan Gupta' });
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [atlasMember], 'Atlas');
      await createGroupRow(ctx.pool, bravoOwner, [], 'Bravo');
      void ungrouped;

      const assignment = await createViaApi(admin, {
        target: { type: 'groups', groupIds: [atlas.id] },
      });

      expect(assignment.targetType).toBe('groups');
      expect(assignment.targets).toEqual({
        type: 'groups',
        groups: [{ id: atlas.id, name: 'Atlas', memberCount: 2, confirmedCount: 0 }],
      });
      expect(assignment.byGroup).toHaveLength(1);
      expect(assignment.byGroup[0]).toMatchObject({ groupId: atlas.id, name: 'Atlas' });
      expect(assignment.byStudent.map((s: { fullName: string }) => s.fullName)).toEqual([
        'Aarav Nair',
        'Bhavna Rao',
      ]);
      expect(assignment.summary.eligibleCount).toBe(2);
    });

    it('deduplicates repeated group ids and trims and collapses text fields', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');

      const response = await as(admin).post('/api/v1/assignments', {
        ...payload({
          title: '  Database   design report  ',
          target: { type: 'groups', groupIds: [group.id, group.id] },
        }),
      });

      expect(response.status).toBe(201);
      expect(response.body.assignment.title).toBe('Database design report');
      expect(response.body.assignment.targets.groups).toHaveLength(1);
    });

    it('P1: rejects a due date in the past or less than a minute away', async () => {
      const admin = await createAdmin(ctx.pool);

      const past = await as(admin).post(
        '/api/v1/assignments',
        payload({ dueDate: futureIso(-HOUR) }),
      );
      const tooSoon = await as(admin).post(
        '/api/v1/assignments',
        payload({ dueDate: futureIso(30_000) }),
      );

      for (const response of [past, tooSoon]) {
        expect(response.status).toBe(422);
        expect(response.body.error.fields.dueDate).toBe(
          'Choose a due date at least a minute from now.',
        );
      }

      const accepted = await as(admin).post(
        '/api/v1/assignments',
        payload({ dueDate: futureIso(70_000) }),
      );
      expect(accepted.status).toBe(201);
    });

    it('P1: checks the one-minute lead time against the database clock', async () => {
      const realNow = Date.now();

      // App clock behind the database: only 30 seconds of real lead time is too soon.
      vi.useFakeTimers({ toFake: ['Date'], now: realNow - 2 * HOUR });
      try {
        const admin = await createAdmin(ctx.pool);
        const tooSoon = await as(admin).post(
          '/api/v1/assignments',
          payload({ dueDate: new Date(realNow + 30_000).toISOString() }),
        );
        expect(tooSoon.status).toBe(422);
        expect(tooSoon.body.error.fields.dueDate).toBe(
          'Choose a due date at least a minute from now.',
        );
      } finally {
        vi.useRealTimers();
      }

      // App clock ahead of the database: a due date 90 seconds from now is valid.
      vi.useFakeTimers({ toFake: ['Date'], now: realNow + HOUR });
      try {
        const admin = await createAdmin(ctx.pool);
        const accepted = await as(admin).post(
          '/api/v1/assignments',
          payload({ dueDate: new Date(realNow + 90_000).toISOString() }),
        );
        expect(accepted.status).toBe(201);
      } finally {
        vi.useRealTimers();
      }
    });

    it('P2: rejects a naive date-time and accepts an explicit offset', async () => {
      const admin = await createAdmin(ctx.pool);

      const naive = await as(admin).post(
        '/api/v1/assignments',
        payload({ dueDate: '2030-01-15T10:00:00' }),
      );
      expect(naive.status).toBe(422);
      expect(naive.body.error.fields.dueDate).toBe('Enter a full date and time with a time zone.');

      const withOffset = await as(admin).post(
        '/api/v1/assignments',
        payload({ dueDate: '2030-01-15T10:00:00+05:30' }),
      );
      expect(withOffset.status).toBe(201);
      expect(withOffset.body.assignment.dueDate).toBe('2030-01-15T04:30:00.000Z');
    });

    it('P2: rejects calendar rollovers and out-of-range clock components', async () => {
      const admin = await createAdmin(ctx.pool);
      const invalidDates = [
        '2090-02-30T10:00:00Z',
        '2090-02-29T10:00:00Z',
        '2100-02-29T10:00:00Z',
        '2090-04-31T10:00:00Z',
        '2090-13-01T10:00:00Z',
        '2090-01-00T10:00:00Z',
        '2090-01-01T24:00:00Z',
        '2090-01-01T10:60:00Z',
        '2090-01-01T10:00:60Z',
        '2090-01-01T10:00:00+24:00',
        '2090-01-01T10:00:00-24:00',
        '2090-01-01T10:00:00+05:60',
      ];

      for (const dueDate of invalidDates) {
        const response = await as(admin).post('/api/v1/assignments', payload({ dueDate }));
        expect(response.status, dueDate).toBe(422);
        expect(response.body.error.fields.dueDate, dueDate).toBe(
          'Enter a full date and time with a time zone.',
        );
      }
    });

    it('P2: accepts a real leap day and minute-precision offsets', async () => {
      const admin = await createAdmin(ctx.pool);

      const leapDay = await as(admin).post(
        '/api/v1/assignments',
        payload({ dueDate: '2096-02-29T10:00:00Z' }),
      );
      const offsetWithoutSeconds = await as(admin).post(
        '/api/v1/assignments',
        payload({ dueDate: '2096-02-29T10:00-03:30' }),
      );

      expect(leapDay.status).toBe(201);
      expect(leapDay.body.assignment.dueDate).toBe('2096-02-29T10:00:00.000Z');
      expect(offsetWithoutSeconds.status).toBe(201);
      expect(offsetWithoutSeconds.body.assignment.dueDate).toBe('2096-02-29T13:30:00.000Z');
    });

    it('P3: rejects non-https, malformed, spaced and over-long OneDrive links', async () => {
      const admin = await createAdmin(ctx.pool);
      const invalidLinks = [
        'http://1drv.ms/f/s!demo',
        'javascript:alert(1)',
        'ftp://1drv.ms/file',
        'not a url',
        'https://1drv.ms/has space',
      ];

      for (const onedriveLink of invalidLinks) {
        const response = await as(admin).post('/api/v1/assignments', payload({ onedriveLink }));
        expect(response.status, `link: ${onedriveLink.slice(0, 40)}`).toBe(422);
        expect(response.body.error.fields.onedriveLink).toBe(
          'Enter a full link that starts with https:// and has no spaces.',
        );
      }

      const blank = await as(admin).post('/api/v1/assignments', payload({ onedriveLink: '   ' }));
      expect(blank.status).toBe(422);
      expect(blank.body.error.fields.onedriveLink).toBe('Add the OneDrive link.');

      const tooLong = `https://1drv.ms/${'a'.repeat(2049 - 'https://1drv.ms/'.length)}`;
      const overLong = await as(admin).post(
        '/api/v1/assignments',
        payload({ onedriveLink: tooLong }),
      );
      expect(overLong.status).toBe(422);
      expect(overLong.body.error.fields.onedriveLink).toBe(
        'Use a link with 2048 characters or fewer.',
      );
    });

    it('P4: validates the target selection', async () => {
      const admin = await createAdmin(ctx.pool);
      const group = await createGroupRow(ctx.pool, await createStudent(ctx.pool), [], 'Atlas');

      const empty = await as(admin).post(
        '/api/v1/assignments',
        payload({ target: { type: 'groups', groupIds: [] } }),
      );
      const unknown = await as(admin).post(
        '/api/v1/assignments',
        payload({
          target: { type: 'groups', groupIds: ['2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11'] },
        }),
      );
      const malformed = await as(admin).post(
        '/api/v1/assignments',
        payload({ target: { type: 'groups', groupIds: ['not-a-uuid'] } }),
      );
      const missing = await as(admin).post('/api/v1/assignments', payload({ target: undefined }));
      const wrongType = await as(admin).post(
        '/api/v1/assignments',
        payload({ target: { type: 'everyone' } }),
      );

      expect(empty.status).toBe(422);
      expect(empty.body.error.fields['target.groupIds']).toBe('Choose at least one group.');
      expect(unknown.status).toBe(422);
      expect(unknown.body.error.fields['target.groupIds']).toBe(
        'Choose groups that still exist, then try again.',
      );
      expect(malformed.status).toBe(422);
      expect(malformed.body.error.fields['target.groupIds']).toBe('This identifier is not valid.');
      expect(missing.status).toBe(422);
      expect(missing.body.error.fields.target).toBe('Choose all students or specific groups.');
      expect(wrongType.status).toBe(422);
      expect(wrongType.body.error.fields['target.type']).toBe(
        'Choose all students or specific groups.',
      );

      const again = await as(admin).post(
        '/api/v1/assignments',
        payload({ target: { type: 'groups', groupIds: [group.id] } }),
      );
      expect(again.status).toBe(201);
    });

    it('P5: forbids students from creating, editing and deleting assignments', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool);
      const assignment = await createViaApi(admin);

      const create = await as(student).post('/api/v1/assignments', payload());
      const update = await as(student).patch(`/api/v1/assignments/${assignment.id}`, {
        title: 'Renamed by student',
      });
      const remove = await as(student).delete(`/api/v1/assignments/${assignment.id}`);

      for (const response of [create, update, remove]) {
        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
      }
      const stored = await ctx.pool.query<{ title: string }>(
        'SELECT title FROM assignments WHERE id = $1',
        [assignment.id],
      );
      expect(stored.rows[0]!.title).toBe('Database design report');
    });

    it('P13: enforces text limits and stores markup as plain text', async () => {
      const admin = await createAdmin(ctx.pool);

      const blankTitle = await as(admin).post('/api/v1/assignments', payload({ title: '   ' }));
      const longTitle = await as(admin).post(
        '/api/v1/assignments',
        payload({ title: 'T'.repeat(121) }),
      );
      const longDescription = await as(admin).post(
        '/api/v1/assignments',
        payload({ description: 'D'.repeat(2001) }),
      );
      const blankDescription = await as(admin).post(
        '/api/v1/assignments',
        payload({ description: '   ' }),
      );

      expect(blankTitle.status).toBe(422);
      expect(blankTitle.body.error.fields.title).toBe('Use 3 to 120 characters for the title.');
      expect(longTitle.status).toBe(422);
      expect(longDescription.status).toBe(422);
      expect(longDescription.body.error.fields.description).toBe(
        'Keep the description to 2000 characters or fewer.',
      );
      expect(blankDescription.status).toBe(422);
      expect(blankDescription.body.error.fields.description).toBe('Add a description.');

      const xss = '<script>alert("xss")</script> & <img src=x onerror=alert(1)>';
      const withMarkup = await as(admin).post(
        '/api/v1/assignments',
        payload({
          title: 'A'.repeat(120),
          description: `${xss}\n${'D'.repeat(2000 - xss.length - 1)}`,
        }),
      );
      expect(withMarkup.status).toBe(201);
      expect(withMarkup.body.assignment.description.startsWith(xss)).toBe(true);
      expect(withMarkup.body.assignment.description).toHaveLength(2000);
    });
  });

  describe('PATCH /api/v1/assignments/:id', () => {
    it('updates scalar fields and returns the fresh admin detail', async () => {
      const admin = await createAdmin(ctx.pool);
      const assignment = await createViaApi(admin);
      const newDue = futureIso(5 * DAY);

      const response = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        title: 'Database design report v2',
        description: 'Second edition of the brief.',
        dueDate: newDue,
        onedriveLink: 'https://1drv.ms/f/s!updated-link',
      });

      expect(response.status).toBe(200);
      expect(response.body.assignment).toMatchObject({
        id: assignment.id,
        title: 'Database design report v2',
        description: 'Second edition of the brief.',
        dueDate: newDue,
        onedriveLink: 'https://1drv.ms/f/s!updated-link',
      });
    });

    it('rejects an empty patch and a malformed id', async () => {
      const admin = await createAdmin(ctx.pool);
      const assignment = await createViaApi(admin);

      const empty = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {});
      const unknownOnly = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        somethingElse: true,
      });
      const malformed = await as(admin).patch('/api/v1/assignments/not-a-uuid', {
        title: 'Valid title',
      });

      expect(empty.status).toBe(422);
      expect(empty.body.error.fields._form).toBe('Send at least one field to change.');
      expect(unknownOnly.status).toBe(422);
      expect(malformed.status).toBe(422);
      expect(malformed.body.error.fields.id).toBe('This identifier is not valid.');
    });

    it('returns 404 for a missing assignment', async () => {
      const admin = await createAdmin(ctx.pool);

      const response = await as(admin).patch(
        '/api/v1/assignments/2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11',
        { title: 'Valid title' },
      );

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('ASSIGNMENT_NOT_FOUND');
    });

    it('P6: allows editing a closed assignment while its past due date is unchanged', async () => {
      const admin = await createAdmin(ctx.pool);
      const closedDue = new Date(Date.now() - HOUR);
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: closedDue,
      });

      const descriptionOnly = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        description: 'Clarified instructions after the deadline.',
      });
      const sameDate = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        dueDate: closedDue.toISOString(),
        title: 'Assignment 1 (closed)',
      });
      const movedIntoPast = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        dueDate: futureIso(-2 * HOUR),
      });
      const movedTooSoon = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        dueDate: futureIso(20_000),
      });

      expect(descriptionOnly.status).toBe(200);
      expect(descriptionOnly.body.assignment.description).toBe(
        'Clarified instructions after the deadline.',
      );
      expect(sameDate.status).toBe(200);
      expect(movedIntoPast.status).toBe(422);
      expect(movedIntoPast.body.error.fields.dueDate).toBe(
        'Choose a due date at least a minute from now.',
      );
      expect(movedTooSoon.status).toBe(422);
    });

    it('P1: checks a changed due date against the database clock', async () => {
      const realNow = Date.now();
      vi.useFakeTimers({ toFake: ['Date'], now: realNow - 2 * HOUR });
      try {
        const admin = await createAdmin(ctx.pool);
        const assignment = await createAssignmentRow(ctx.pool, { createdBy: admin.id });

        const tooSoon = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
          dueDate: new Date(realNow + 30_000).toISOString(),
        });

        expect(tooSoon.status).toBe(422);
        expect(tooSoon.body.error.fields.dueDate).toBe(
          'Choose a due date at least a minute from now.',
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('P7: moving a due date later reclassifies late confirmations and overdue work honestly', async () => {
      const admin = await createAdmin(ctx.pool);
      const lateStudent = await createStudent(ctx.pool, { fullName: 'Late Learner' });
      const pendingStudent = await createStudent(ctx.pool, { fullName: 'Pending Learner' });
      const closedDue = new Date(Date.now() - 2 * HOUR);
      const assignment = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: closedDue,
      });
      await recordSubmission(ctx.pool, assignment.id, lateStudent.id, new Date(Date.now() - HOUR));

      const before = await as(admin).get(`/api/v1/assignments/${assignment.id}`);
      expect(before.body.assignment.summary).toMatchObject({
        eligibleCount: 2,
        confirmedCount: 1,
        pendingCount: 1,
        lateCount: 1,
        overduePendingCount: 1,
        completionPct: 50,
      });
      expect(
        before.body.assignment.byStudent.find((row: { id: string }) => row.id === lateStudent.id),
      ).toMatchObject({ status: 'confirmed_late', timeliness: 'late' });
      expect(
        before.body.assignment.byStudent.find(
          (row: { id: string }) => row.id === pendingStudent.id,
        ),
      ).toMatchObject({ status: 'overdue', timeliness: null });

      const extended = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        dueDate: futureIso(2 * DAY),
      });

      expect(extended.status).toBe(200);
      expect(extended.body.assignment).toMatchObject({
        state: 'active',
        summary: {
          eligibleCount: 2,
          confirmedCount: 1,
          pendingCount: 1,
          lateCount: 0,
          overduePendingCount: 0,
          completionPct: 50,
        },
      });
      expect(
        extended.body.assignment.byStudent.find((row: { id: string }) => row.id === lateStudent.id),
      ).toMatchObject({ status: 'confirmed', timeliness: 'on_time' });
      expect(
        extended.body.assignment.byStudent.find(
          (row: { id: string }) => row.id === pendingStudent.id,
        ),
      ).toMatchObject({ status: 'pending', timeliness: null });
    });

    it('P8: refuses to remove a targeted group that has confirmations, and changes nothing', async () => {
      const admin = await createAdmin(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool);
      const atlasMember = await createStudent(ctx.pool);
      const bravoOwner = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [atlasMember], 'Atlas');
      const bravo = await createGroupRow(ctx.pool, bravoOwner, [], 'Bravo');
      const assignment = await createViaApi(admin, {
        target: { type: 'groups', groupIds: [atlas.id, bravo.id] },
      });
      await recordSubmission(ctx.pool, assignment.id, atlasMember.id);

      const locked = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        title: 'Renamed in the same request',
        target: { type: 'groups', groupIds: [bravo.id] },
      });

      expect(locked.status).toBe(409);
      expect(locked.body.error.code).toBe('TARGET_GROUP_LOCKED');
      expect(locked.body.error.details.groups).toEqual([
        { groupId: atlas.id, name: 'Atlas', confirmedCount: 1 },
      ]);
      expect(locked.body.error.fields.target).toContain('Atlas already has confirmed submissions');

      // The rejected transaction rolled back completely: title and targets are untouched.
      const afterRejection = await as(admin).get(`/api/v1/assignments/${assignment.id}`);
      expect(afterRejection.body.assignment.title).toBe('Database design report');
      expect(
        afterRejection.body.assignment.targets.groups.map((g: { id: string }) => g.id).sort(),
      ).toEqual([atlas.id, bravo.id].sort());

      const removable = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        target: { type: 'groups', groupIds: [atlas.id] },
      });
      expect(removable.status).toBe(200);
      expect(removable.body.assignment.targets.groups.map((g: { id: string }) => g.id)).toEqual([
        atlas.id,
      ]);
      expect(removable.body.assignment.targets.groups[0]).toMatchObject({
        id: atlas.id,
        confirmedCount: 1,
        memberCount: 2,
      });
    });

    it('P9: switching from all students to specific groups must keep every confirmed group', async () => {
      const admin = await createAdmin(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool);
      const atlasMember = await createStudent(ctx.pool);
      const bravoOwner = await createStudent(ctx.pool);
      const ungrouped = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [atlasMember], 'Atlas');
      const bravo = await createGroupRow(ctx.pool, bravoOwner, [], 'Bravo');
      void ungrouped;
      const assignment = await createViaApi(admin);
      await recordSubmission(ctx.pool, assignment.id, bravoOwner.id);

      const blocked = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        target: { type: 'groups', groupIds: [atlas.id] },
      });

      expect(blocked.status).toBe(409);
      expect(blocked.body.error.code).toBe('CONFIRMED_GROUPS_REQUIRED');
      expect(blocked.body.error.details.groupIds).toEqual([bravo.id]);
      expect(blocked.body.error.fields.target).toContain('Bravo');

      const allowed = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        target: { type: 'groups', groupIds: [atlas.id, bravo.id] },
      });

      expect(allowed.status).toBe(200);
      expect(allowed.body.assignment.targetType).toBe('groups');
      expect(allowed.body.assignment.targets.groups.map((g: { name: string }) => g.name)).toEqual([
        'Atlas',
        'Bravo',
      ]);
      expect(
        allowed.body.assignment.targets.groups.find((g: { name: string }) => g.name === 'Bravo'),
      ).toMatchObject({ confirmedCount: 1, memberCount: 1 });
      expect(allowed.body.assignment.summary).toMatchObject({
        eligibleCount: 3,
        confirmedCount: 1,
        pendingCount: 2,
      });
      expect(allowed.body.assignment.totalConfirmationCount).toBe(1);
    });

    it('P9: switching from specific groups to all students is always allowed', async () => {
      const admin = await createAdmin(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool);
      const bravoOwner = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [], 'Atlas');
      await createGroupRow(ctx.pool, bravoOwner, [], 'Bravo');
      const assignment = await createViaApi(admin, {
        target: { type: 'groups', groupIds: [atlas.id] },
      });
      await recordSubmission(ctx.pool, assignment.id, atlasOwner.id);

      const response = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        target: { type: 'all' },
      });

      expect(response.status).toBe(200);
      expect(response.body.assignment.targetType).toBe('all');
      expect(response.body.assignment.targets).toEqual({ type: 'all', groups: [] });
      expect(response.body.assignment.summary).toMatchObject({
        eligibleCount: 2,
        confirmedCount: 1,
        pendingCount: 1,
      });
    });

    it('P10: adding groups to the target list makes their members eligible as pending', async () => {
      const admin = await createAdmin(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool);
      const bravoOwner = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [], 'Atlas');
      const bravo = await createGroupRow(ctx.pool, bravoOwner, [], 'Bravo');
      const assignment = await createViaApi(admin, {
        target: { type: 'groups', groupIds: [atlas.id] },
      });
      await recordSubmission(ctx.pool, assignment.id, atlasOwner.id);

      const before = await as(bravoOwner).get('/api/v1/assignments');
      expect(before.body.assignments).toHaveLength(0);
      expect(before.body.hiddenCount).toBe(1);

      const response = await as(admin).patch(`/api/v1/assignments/${assignment.id}`, {
        target: { type: 'groups', groupIds: [atlas.id, bravo.id] },
      });

      expect(response.status).toBe(200);
      expect(response.body.assignment.summary).toMatchObject({
        eligibleCount: 2,
        confirmedCount: 1,
        pendingCount: 1,
      });

      const after = await as(bravoOwner).get('/api/v1/assignments');
      expect(after.body.assignments).toHaveLength(1);
      expect(after.body.assignments[0]).toMatchObject({
        id: assignment.id,
        myStatus: 'pending',
        isOverdue: false,
      });
    });

    it('P14: an assignment whose target group disappeared reports zero eligible students cleanly', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const group = await createGroupRow(ctx.pool, owner, [], 'Atlas');
      const assignment = await createViaApi(admin, {
        target: { type: 'groups', groupIds: [group.id] },
      });

      const leave = await as(owner).post(`/api/v1/groups/${group.id}/leave`);
      expect(leave.body.groupDeleted).toBe(true);

      const detail = await as(admin).get(`/api/v1/assignments/${assignment.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.assignment.summary).toEqual({
        eligibleCount: 0,
        confirmedCount: 0,
        pendingCount: 0,
        lateCount: 0,
        overduePendingCount: 0,
        completionPct: 0,
      });
      expect(detail.body.assignment.byGroup).toEqual([]);
      expect(detail.body.assignment.byStudent).toEqual([]);
      expect(detail.body.assignment.targets).toEqual({ type: 'groups', groups: [] });

      const list = await as(admin).get('/api/v1/assignments');
      expect(list.body.assignments[0]).toMatchObject({
        id: assignment.id,
        eligibleCount: 0,
        confirmedCount: 0,
        pendingCount: 0,
        overduePendingCount: 0,
        completionPct: 0,
        targetGroupCount: 0,
        targetGroupNames: [],
      });
    });
  });

  describe('DELETE /api/v1/assignments/:id', () => {
    it('P11: deletes an assignment with its confirmations and reports how many were removed', async () => {
      const admin = await createAdmin(ctx.pool);
      const first = await createStudent(ctx.pool);
      const second = await createStudent(ctx.pool);
      const assignment = await createViaApi(admin);
      const untouched = await createViaApi(admin, { title: 'Second assignment' });
      await recordSubmission(ctx.pool, assignment.id, first.id);
      await recordSubmission(ctx.pool, assignment.id, second.id);

      const response = await as(admin).delete(`/api/v1/assignments/${assignment.id}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ deletedId: assignment.id, deletedConfirmations: 2 });

      const confirmations = await ctx.pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM submissions WHERE assignment_id = $1',
        [assignment.id],
      );
      expect(confirmations.rows[0]!.count).toBe(0);

      const again = await as(admin).delete(`/api/v1/assignments/${assignment.id}`);
      expect(again.status).toBe(404);
      expect(again.body.error.code).toBe('ASSIGNMENT_NOT_FOUND');

      const studentList = await as(first).get('/api/v1/assignments');
      expect(studentList.body.assignments.map((a: { id: string }) => a.id)).toEqual([untouched.id]);
    });
  });

  describe('GET /api/v1/assignments (student view)', () => {
    it('lists only eligible assignments with status, overdue flag, group progress and summary', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const otherOwner = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, owner, [member], 'Atlas');
      const bravo = await createGroupRow(ctx.pool, otherOwner, [], 'Bravo');

      const overdueForAll = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Overdue for everyone',
        dueDate: new Date(Date.now() - DAY),
      });
      const futureForAll = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Future for everyone',
        dueDate: new Date(Date.now() + 2 * DAY),
      });
      const groupTask = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Atlas group task',
        target: { type: 'groups', groupIds: [atlas.id] },
        dueDate: new Date(Date.now() + 3 * DAY),
      });
      const bravoTask = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Bravo only task',
        target: { type: 'groups', groupIds: [bravo.id] },
        dueDate: new Date(Date.now() + 4 * DAY),
      });
      const closedGroupTask = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Closed Atlas group task',
        target: { type: 'groups', groupIds: [atlas.id] },
        dueDate: new Date(Date.now() - HOUR),
      });
      void bravoTask;

      // owner: submitted on time on futureForAll; late on closedGroupTask; pending overdue on overdueForAll.
      await recordSubmission(ctx.pool, futureForAll.id, owner.id);
      await recordSubmission(ctx.pool, overdueForAll.id, owner.id, new Date(Date.now() - 2 * HOUR));
      await recordSubmission(
        ctx.pool,
        closedGroupTask.id,
        owner.id,
        new Date(Date.now() - 10 * 60_000),
      );
      // member: submitted on groupTask only, late on overdueForAll.
      await recordSubmission(ctx.pool, groupTask.id, member.id);
      await recordSubmission(ctx.pool, overdueForAll.id, member.id, new Date(Date.now() - DAY));

      const response = await as(owner).get('/api/v1/assignments');

      expect(response.status).toBe(200);
      expect(response.body.hiddenCount).toBe(1);
      expect(response.body.assignments.map((a: { title: string }) => a.title)).toEqual([
        'Overdue for everyone',
        'Closed Atlas group task',
        'Future for everyone',
        'Atlas group task',
      ]);
      const byTitle = Object.fromEntries(
        response.body.assignments.map((a: { title: string }) => [a.title, a]),
      );
      expect(byTitle['Closed Atlas group task']).toMatchObject({
        state: 'closed',
        myStatus: 'submitted_late',
        isOverdue: false,
        targetType: 'groups',
        groupProgress: { confirmed: 1, expected: 2 },
      });
      expect(byTitle['Overdue for everyone']).toMatchObject({
        state: 'closed',
        myStatus: 'submitted_late',
        isOverdue: false,
        groupProgress: { confirmed: 2, expected: 2 },
      });
      expect(byTitle['Future for everyone']).toMatchObject({
        state: 'active',
        myStatus: 'submitted',
        isOverdue: false,
        groupProgress: { confirmed: 1, expected: 2 },
      });
      expect(byTitle['Atlas group task']).toMatchObject({
        state: 'active',
        myStatus: 'pending',
        confirmedAt: null,
        isOverdue: false,
        groupProgress: { confirmed: 1, expected: 2 },
      });
      expect(typeof byTitle['Future for everyone'].confirmedAt).toBe('string');
      expect(response.body.summary).toEqual({
        total: 4,
        submitted: 1,
        submittedLate: 2,
        pending: 1,
        overdue: 0,
      });
    });

    it('reports overdue pending work, null group progress without a group, and hides group tasks', async () => {
      const admin = await createAdmin(ctx.pool);
      const loner = await createStudent(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [], 'Atlas');
      await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Overdue for everyone',
        dueDate: new Date(Date.now() - DAY),
      });
      await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Atlas group task',
        target: { type: 'groups', groupIds: [atlas.id] },
        dueDate: new Date(Date.now() + DAY),
      });

      const response = await as(loner).get('/api/v1/assignments');

      expect(response.status).toBe(200);
      expect(response.body.hiddenCount).toBe(1);
      expect(response.body.assignments).toHaveLength(1);
      expect(response.body.assignments[0]).toMatchObject({
        title: 'Overdue for everyone',
        state: 'closed',
        myStatus: 'pending',
        confirmedAt: null,
        isOverdue: true,
        groupProgress: null,
      });
      expect(response.body.summary).toEqual({
        total: 1,
        submitted: 0,
        submittedLate: 0,
        pending: 0,
        overdue: 1,
      });
    });
  });

  describe('GET /api/v1/assignments/:id (student view)', () => {
    it('returns the assignment with the group roll and never for ineligible students', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
      const member = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
      const loner = await createStudent(ctx.pool, { fullName: 'Chirag Patel' });
      const atlas = await createGroupRow(ctx.pool, owner, [member], 'Atlas');
      const due = new Date(Date.now() + DAY);
      const groupTask = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        description: 'Group submission on OneDrive.',
        dueDate: due,
        target: { type: 'groups', groupIds: [atlas.id] },
      });
      await recordSubmission(ctx.pool, groupTask.id, member.id);

      const forMember = await as(member).get(`/api/v1/assignments/${groupTask.id}`);
      const forOwner = await as(owner).get(`/api/v1/assignments/${groupTask.id}`);
      const forLoner = await as(loner).get(`/api/v1/assignments/${groupTask.id}`);

      expect(forMember.status).toBe(200);
      expect(forMember.body.assignment).toMatchObject({
        id: groupTask.id,
        title: groupTask.title,
        description: 'Group submission on OneDrive.',
        dueDate: due.toISOString(),
        onedriveLink: 'https://1drv.ms/f/s!demo-link',
        state: 'active',
        targetType: 'groups',
        targetGroupName: 'Atlas',
        myStatus: 'submitted',
        confirmedAt: expect.any(String),
        isOverdue: false,
      });
      expect(forMember.body.assignment.group).toMatchObject({
        id: atlas.id,
        name: 'Atlas',
        confirmed: 1,
        expected: 2,
      });
      expect(forMember.body.assignment.group.members).toEqual([
        {
          id: owner.id,
          fullName: 'Aarav Nair',
          isYou: false,
          confirmed: false,
          confirmedAt: null,
          timeliness: null,
        },
        {
          id: member.id,
          fullName: 'Bhavna Rao',
          isYou: true,
          confirmed: true,
          confirmedAt: expect.any(String),
          timeliness: 'on_time',
        },
      ]);

      expect(forOwner.body.assignment).toMatchObject({
        myStatus: 'pending',
        confirmedAt: null,
        isOverdue: false,
      });
      expect(forOwner.body.assignment.group.confirmed).toBe(1);

      expect(forLoner.status).toBe(404);
      expect(forLoner.body.error.code).toBe('ASSIGNMENT_NOT_FOUND');
    });

    it('marks a late confirmation in the group roll and omits targetGroupName for all-student tasks', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const member = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, owner, [member], 'Atlas');
      const closedDue = new Date(Date.now() - HOUR);
      const task = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: closedDue,
        target: { type: 'groups', groupIds: [atlas.id] },
      });
      await recordSubmission(ctx.pool, task.id, owner.id, new Date(Date.now() - 10 * 60_000));

      const late = await as(owner).get(`/api/v1/assignments/${task.id}`);
      expect(late.body.assignment).toMatchObject({
        myStatus: 'submitted_late',
        isOverdue: false,
        state: 'closed',
      });
      expect(late.body.assignment.group.members[0]).toMatchObject({
        isYou: true,
        confirmed: true,
        timeliness: 'late',
      });

      const forAll = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        dueDate: closedDue,
      });
      const pendingOverdue = await as(member).get(`/api/v1/assignments/${forAll.id}`);
      expect(pendingOverdue.body.assignment).toMatchObject({
        targetType: 'all',
        targetGroupName: null,
        myStatus: 'pending',
        isOverdue: true,
        state: 'closed',
      });
      expect(pendingOverdue.body.assignment.group).toMatchObject({ name: 'Atlas', confirmed: 0 });
    });

    it('returns 404 for a missing assignment and 422 for a malformed id', async () => {
      const student = await createStudent(ctx.pool);

      const missing = await as(student).get(
        '/api/v1/assignments/2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11',
      );
      const malformed = await as(student).get('/api/v1/assignments/nope');

      expect(missing.status).toBe(404);
      expect(malformed.status).toBe(422);
      expect(malformed.body.error.fields.id).toBe('This identifier is not valid.');
    });
  });

  describe('GET /api/v1/assignments and /:id (admin view)', () => {
    it('lists every assignment with completion counts', async () => {
      const admin = await createAdmin(ctx.pool);
      const first = await createStudent(ctx.pool);
      const second = await createStudent(ctx.pool);
      const later = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Later task',
        dueDate: new Date(Date.now() + 5 * DAY),
      });
      const closed = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        title: 'Closed task',
        dueDate: new Date(Date.now() - DAY),
      });
      await recordSubmission(ctx.pool, closed.id, first.id, new Date(Date.now() - 2 * DAY));

      const response = await as(admin).get('/api/v1/assignments');

      expect(response.status).toBe(200);
      expect(response.body.assignments.map((a: { title: string }) => a.title)).toEqual([
        'Closed task',
        'Later task',
      ]);
      expect(response.body.assignments[0]).toEqual({
        id: closed.id,
        title: 'Closed task',
        dueDate: closed.dueDate.toISOString(),
        state: 'closed',
        targetType: 'all',
        targetGroupCount: 0,
        targetGroupNames: [],
        eligibleCount: 2,
        confirmedCount: 1,
        pendingCount: 1,
        overduePendingCount: 1,
        completionPct: 50,
        createdAt: expect.any(String),
      });
      expect(response.body.assignments[1]).toMatchObject({
        id: later.id,
        state: 'active',
        eligibleCount: 2,
        confirmedCount: 0,
        pendingCount: 2,
        overduePendingCount: 0,
        completionPct: 0,
      });
      void second;
    });

    it('includes the names of targeted groups in the admin list', async () => {
      const admin = await createAdmin(ctx.pool);
      const owner = await createStudent(ctx.pool);
      const atlas = await createGroupRow(ctx.pool, owner, [], 'Atlas');
      const bravo = await createGroupRow(ctx.pool, await createStudent(ctx.pool), [], 'Bravo');
      const targeted = await createAssignmentRow(ctx.pool, {
        createdBy: admin.id,
        target: { type: 'groups', groupIds: [bravo.id, atlas.id] },
      });

      const response = await as(admin).get('/api/v1/assignments');

      expect(response.body.assignments[0]).toMatchObject({
        id: targeted.id,
        targetType: 'groups',
        targetGroupCount: 2,
        targetGroupNames: ['Atlas', 'Bravo'],
      });
    });

    it('returns per-group and per-student progress in the admin detail', async () => {
      const admin = await createAdmin(ctx.pool);
      const atlasOwner = await createStudent(ctx.pool, { fullName: 'Aarav Nair' });
      const atlasMember = await createStudent(ctx.pool, { fullName: 'Bhavna Rao' });
      const bravoOwner = await createStudent(ctx.pool, { fullName: 'Diya Singh' });
      const atlas = await createGroupRow(ctx.pool, atlasOwner, [atlasMember], 'Atlas');
      const bravo = await createGroupRow(ctx.pool, bravoOwner, [], 'Bravo');
      const assignment = await createViaApi(admin);
      await recordSubmission(ctx.pool, assignment.id, atlasOwner.id);
      await recordSubmission(ctx.pool, assignment.id, atlasMember.id);

      const response = await as(admin).get(`/api/v1/assignments/${assignment.id}`);

      expect(response.status).toBe(200);
      expect(response.body.assignment.byGroup).toEqual([
        {
          groupId: atlas.id,
          name: 'Atlas',
          memberCount: 2,
          eligibleCount: 2,
          confirmedCount: 2,
          completionPct: 100,
          status: 'complete',
        },
        {
          groupId: bravo.id,
          name: 'Bravo',
          memberCount: 1,
          eligibleCount: 1,
          confirmedCount: 0,
          completionPct: 0,
          status: 'not_started',
        },
      ]);
      expect(response.body.assignment.groupConfirmations).toEqual([
        { groupId: atlas.id, confirmedCount: 2 },
      ]);
      expect(response.body.assignment.summary).toEqual({
        eligibleCount: 3,
        confirmedCount: 2,
        pendingCount: 1,
        lateCount: 0,
        overduePendingCount: 0,
        completionPct: 67,
      });
      expect(response.body.assignment.byStudent[0]).toMatchObject({
        id: atlasOwner.id,
        fullName: 'Aarav Nair',
        groupId: atlas.id,
        groupName: 'Atlas',
        status: 'confirmed',
        timeliness: 'on_time',
      });
      expect(response.body.assignment.byStudent[2]).toMatchObject({
        id: bravoOwner.id,
        groupName: 'Bravo',
        status: 'pending',
        confirmedAt: null,
        timeliness: null,
      });
      expect(response.body.assignment.totalConfirmationCount).toBe(2);
    });

    it('uses the same database clock for state and per-student status', async () => {
      const admin = await createAdmin(ctx.pool);
      const student = await createStudent(ctx.pool, { fullName: 'Clock Student' });
      const dueDate = new Date(Date.now() + 30 * MINUTE);
      const assignment = await createAssignmentRow(ctx.pool, { createdBy: admin.id, dueDate });

      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + HOUR });
      try {
        const response = await as(admin).get(`/api/v1/assignments/${assignment.id}`);

        expect(response.status).toBe(200);
        expect(response.body.assignment.state).toBe('active');
        expect(response.body.assignment.byStudent).toEqual([
          expect.objectContaining({ id: student.id, status: 'pending', confirmedAt: null }),
        ]);
        expect(response.body.assignment.summary).toMatchObject({
          eligibleCount: 1,
          pendingCount: 1,
          overduePendingCount: 0,
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('returns 404 for a missing assignment', async () => {
      const admin = await createAdmin(ctx.pool);

      const response = await as(admin).get(
        '/api/v1/assignments/2f1c1a9e-2f38-4a3f-9d2e-1f0d6a5b7c11',
      );

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('ASSIGNMENT_NOT_FOUND');
    });

    it('requires authentication for both roles', async () => {
      const response = await request(ctx.app).get('/api/v1/assignments');
      expect(response.status).toBe(401);
    });
  });
});
