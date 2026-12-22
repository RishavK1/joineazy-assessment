import { http, HttpResponse } from 'msw';
import { API_URL } from '../lib/env';
import type {
  AdminAssignmentDetail,
  AdminGroupListItem,
  AdminGroupMember,
  AdminOverview,
  AdminStudentDetail,
  AdminStudentListItem,
  Group,
  StudentAssignmentDetail,
  StudentAssignmentsResponse,
  User,
} from '../lib/types';

export const api = (path: string): string => `${API_URL}${path}`;

export const IDS = {
  admin: '11111111-1111-4111-8111-111111111111',
  aarav: '22222222-2222-4222-8222-222222222222',
  bhavna: '33333333-3333-4333-8333-333333333333',
  chirag: '44444444-4444-4444-8444-444444444444',
  atlas: '55555555-5555-4555-8555-555555555555',
  bravo: '66666666-6666-4666-8666-666666666666',
  assignmentDue: '77777777-7777-4777-8777-777777777777',
  assignmentOverdue: '88888888-8888-4888-8888-888888888888',
  assignmentClosed: '99999999-9999-4999-8999-999999999999',
} as const;

export const studentUser: User = {
  id: IDS.aarav,
  fullName: 'Aarav Nair',
  email: 'aarav.nair@college.test',
  studentCode: '2023UCS1001',
  role: 'student',
  createdAt: '2026-11-01T09:00:00.000Z',
};

export const adminUser: User = {
  id: IDS.admin,
  fullName: 'Dr. Meera Krishnan',
  email: 'professor@college.test',
  studentCode: null,
  role: 'admin',
  createdAt: '2026-11-01T09:00:00.000Z',
};

export function errorResponse(
  status: number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
) {
  return HttpResponse.json({ error: { code, message, ...extra } }, { status });
}

export const meHandler = (user: User = studentUser) =>
  http.get(api('/auth/me'), () => HttpResponse.json({ user }));

export const studentAssignments: StudentAssignmentsResponse = {
  assignments: [
    {
      id: IDS.assignmentClosed,
      title: 'ER diagram and schema report',
      dueDate: '2026-12-18T16:30:00.000Z',
      state: 'closed',
      myStatus: 'submitted',
      confirmedAt: '2026-12-17T10:12:00.000Z',
      isOverdue: false,
      targetType: 'all',
      groupProgress: { confirmed: 4, expected: 4 },
    },
    {
      id: IDS.assignmentOverdue,
      title: 'Normalisation worksheet',
      dueDate: '2026-12-20T16:30:00.000Z',
      state: 'closed',
      myStatus: 'pending',
      confirmedAt: null,
      isOverdue: true,
      targetType: 'groups',
      groupProgress: { confirmed: 1, expected: 4 },
    },
    {
      id: IDS.assignmentDue,
      title: 'Query performance memo',
      dueDate: '2099-12-23T16:30:00.000Z',
      state: 'active',
      myStatus: 'pending',
      confirmedAt: null,
      isOverdue: false,
      targetType: 'all',
      groupProgress: { confirmed: 2, expected: 4 },
    },
  ],
  hiddenCount: 2,
  summary: { total: 3, submitted: 1, submittedLate: 0, pending: 1, overdue: 1 },
};

export function makeAssignments(
  overrides: Partial<StudentAssignmentsResponse> = {},
): StudentAssignmentsResponse {
  return { ...studentAssignments, ...overrides };
}

export const atlasGroup: Group = {
  id: IDS.atlas,
  name: 'Atlas',
  ownerId: IDS.aarav,
  createdAt: '2026-11-02T09:00:00.000Z',
  targetedAssignmentCount: 2,
  confirmedOnTargetedCount: 1,
  members: [
    {
      id: IDS.aarav,
      fullName: 'Aarav Nair',
      email: 'aarav.nair@college.test',
      studentCode: '2023UCS1001',
      isOwner: true,
      joinedAt: '2026-11-02T09:00:00.000Z',
    },
    {
      id: IDS.bhavna,
      fullName: 'Bhavna Rao',
      email: 'bhavna.rao@college.test',
      studentCode: '2023UCS1002',
      isOwner: false,
      joinedAt: '2026-11-03T09:00:00.000Z',
    },
    {
      id: IDS.chirag,
      fullName: 'Chirag Patel',
      email: 'chirag.patel@college.test',
      studentCode: '2023UCS1003',
      isOwner: false,
      joinedAt: '2026-11-04T09:00:00.000Z',
    },
  ],
};

export const pendingAssignmentDetail: StudentAssignmentDetail = {
  id: IDS.assignmentDue,
  title: 'Query performance memo',
  description: 'Explain the query plan and propose one index.',
  dueDate: '2099-12-23T16:30:00.000Z',
  onedriveLink: 'https://1drv.ms/f/s!demo-link',
  state: 'active',
  targetType: 'all',
  targetGroupName: null,
  myStatus: 'pending',
  confirmedAt: null,
  isOverdue: false,
  group: {
    id: IDS.atlas,
    name: 'Atlas',
    confirmed: 1,
    expected: 3,
    members: [
      {
        id: IDS.aarav,
        fullName: 'Aarav Nair',
        isYou: true,
        confirmed: false,
        confirmedAt: null,
        timeliness: null,
      },
      {
        id: IDS.bhavna,
        fullName: 'Bhavna Rao',
        isYou: false,
        confirmed: true,
        confirmedAt: '2026-12-21T08:00:00.000Z',
        timeliness: 'on_time',
      },
      {
        id: IDS.chirag,
        fullName: 'Chirag Patel',
        isYou: false,
        confirmed: false,
        confirmedAt: null,
        timeliness: null,
      },
    ],
  },
};

export const overdueAssignmentDetail: StudentAssignmentDetail = {
  ...pendingAssignmentDetail,
  id: IDS.assignmentOverdue,
  title: 'Normalisation worksheet',
  dueDate: '2026-12-20T16:30:00.000Z',
  state: 'closed',
  targetType: 'groups',
  targetGroupName: 'Atlas',
  isOverdue: true,
};

export const adminGroupMember = (overrides: Partial<AdminGroupMember> = {}): AdminGroupMember => ({
  id: IDS.aarav,
  fullName: 'Aarav Nair',
  email: 'aarav.nair@college.test',
  studentCode: '2023UCS1001',
  ...overrides,
});

export const adminGroup = (overrides: Partial<AdminGroupListItem> = {}): AdminGroupListItem => ({
  id: IDS.atlas,
  name: 'Atlas',
  ownerName: 'Aarav Nair',
  memberCount: 3,
  createdAt: '2026-11-02T09:00:00.000Z',
  targetedAssignmentCount: 2,
  expectedConfirmations: 4,
  confirmedCount: 3,
  pendingCount: 1,
  overduePendingCount: 1,
  completionPct: 75,
  members: [
    adminGroupMember(),
    adminGroupMember({
      id: IDS.bhavna,
      fullName: 'Bhavna Rao',
      email: 'bhavna.rao@college.test',
      studentCode: '2023UCS1002',
    }),
  ],
  ...overrides,
});

export const adminAssignmentDetail = (
  overrides: Partial<AdminAssignmentDetail> = {},
): AdminAssignmentDetail => ({
  id: IDS.assignmentOverdue,
  title: 'Normalisation worksheet',
  description: 'Normalise the schema up to third normal form and upload the PDF.',
  dueDate: '2026-12-20T16:30:00.000Z',
  onedriveLink: 'https://1drv.ms/f/s!demo-link',
  state: 'closed',
  targetType: 'groups',
  createdAt: '2026-12-10T09:00:00.000Z',
  updatedAt: '2026-12-10T09:00:00.000Z',
  targets: {
    type: 'groups',
    groups: [{ id: IDS.atlas, name: 'Atlas', memberCount: 3, confirmedCount: 1 }],
  },
  groupConfirmations: [{ groupId: IDS.atlas, confirmedCount: 1 }],
  totalConfirmationCount: 1,
  summary: {
    eligibleCount: 3,
    confirmedCount: 1,
    pendingCount: 2,
    lateCount: 0,
    overduePendingCount: 2,
    completionPct: 33,
  },
  byGroup: [
    {
      groupId: IDS.atlas,
      name: 'Atlas',
      memberCount: 3,
      eligibleCount: 3,
      confirmedCount: 1,
      completionPct: 33,
      status: 'in_progress',
    },
    {
      groupId: IDS.bravo,
      name: 'Bravo',
      memberCount: 0,
      eligibleCount: 0,
      confirmedCount: 0,
      completionPct: 0,
      status: 'none',
    },
  ],
  byStudent: [
    {
      id: IDS.chirag,
      fullName: 'Chirag Patel',
      studentCode: '2023UCS1003',
      email: 'chirag.patel@college.test',
      groupId: IDS.atlas,
      groupName: 'Atlas',
      status: 'pending',
      confirmedAt: null,
      timeliness: null,
    },
    {
      id: IDS.aarav,
      fullName: 'Aarav Nair',
      studentCode: '2023UCS1001',
      email: 'aarav.nair@college.test',
      groupId: IDS.atlas,
      groupName: 'Atlas',
      status: 'overdue',
      confirmedAt: null,
      timeliness: null,
    },
    {
      id: IDS.bhavna,
      fullName: 'Bhavna Rao',
      studentCode: '2023UCS1002',
      email: 'bhavna.rao@college.test',
      groupId: IDS.atlas,
      groupName: 'Atlas',
      status: 'confirmed',
      confirmedAt: '2026-12-19T10:00:00.000Z',
      timeliness: 'on_time',
    },
  ],
  ...overrides,
});

export const adminOverview: AdminOverview = {
  counts: { students: 12, groups: 3, assignments: 5, activeAssignments: 3 },
  completion: { confirmed: 26, expected: 49, pct: 53 },
  dueSoon: [
    {
      id: IDS.assignmentDue,
      title: 'Query performance memo',
      dueDate: '2099-12-23T16:30:00.000Z',
      pendingCount: 7,
      eligibleCount: 12,
    },
  ],
  attentionGroups: [
    { id: IDS.atlas, name: 'Atlas', memberCount: 4, pendingCount: 5, overduePendingCount: 3 },
  ],
  recentConfirmations: [
    {
      submissionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      studentName: 'Lavanya Reddy',
      assignmentId: IDS.assignmentDue,
      assignmentTitle: 'Query performance memo',
      confirmedAt: '2026-12-21T07:00:00.000Z',
      timeliness: 'on_time',
    },
    {
      submissionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      studentName: 'Eshan Gupta',
      assignmentId: IDS.assignmentOverdue,
      assignmentTitle: 'Normalisation worksheet',
      confirmedAt: '2026-12-21T06:00:00.000Z',
      timeliness: 'late',
    },
  ],
};

export const adminStudentRow = (
  overrides: Partial<AdminStudentListItem> = {},
): AdminStudentListItem => ({
  id: IDS.aarav,
  fullName: 'Aarav Nair',
  studentCode: '2023UCS1001',
  email: 'aarav.nair@college.test',
  groupId: IDS.atlas,
  groupName: 'Atlas',
  eligibleCount: 5,
  confirmedCount: 4,
  completionPct: 80,
  status: 'in_progress',
  ...overrides,
});

export const adminStudentDetail: AdminStudentDetail = {
  student: {
    id: IDS.aarav,
    fullName: 'Aarav Nair',
    email: 'aarav.nair@college.test',
    studentCode: '2023UCS1001',
    createdAt: '2026-11-01T09:00:00.000Z',
    group: { id: IDS.atlas, name: 'Atlas' },
    eligibleCount: 5,
    confirmedCount: 4,
    completionPct: 80,
  },
  assignments: [
    {
      id: IDS.assignmentClosed,
      title: 'ER diagram and schema report',
      dueDate: '2026-12-18T16:30:00.000Z',
      state: 'closed',
      targetType: 'all',
      status: 'confirmed',
      confirmedAt: '2026-12-17T10:12:00.000Z',
      timeliness: 'on_time',
    },
  ],
};
