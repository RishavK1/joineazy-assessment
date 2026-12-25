import { http, HttpResponse } from 'msw';
import { API_URL } from '../lib/env';
import type {
  CourseRef,
  Group,
  ProfessorAssignmentDetail,
  ProfessorAssignmentListItem,
  ProfessorCourse,
  ProfessorGroupListItem,
  ProfessorGroupsResponse,
  ProfessorOverview,
  ProfessorStudentDetail,
  ProfessorStudentListItem,
  ProfessorStudentsResponse,
  StudentAssignmentDetail,
  StudentAssignmentsResponse,
  StudentCourse,
  User,
} from '../lib/types';

export const api = (path: string): string => `${API_URL}${path}`;

export const IDS = {
  professor: '11111111-1111-4111-8111-111111111111',
  professor2: '11111111-1111-4111-8111-111111111112',
  aarav: '22222222-2222-4222-8222-222222222222',
  bhavna: '33333333-3333-4333-8333-333333333333',
  chirag: '44444444-4444-4444-8444-444444444444',
  atlas: '55555555-5555-4555-8555-555555555555',
  bravo: '66666666-6666-4666-8666-666666666666',
  cs301: 'c0000001-0000-4000-8000-000000000001',
  cs302: 'c0000002-0000-4000-8000-000000000002',
  cs303: 'c0000003-0000-4000-8000-000000000003',
  atlasWeb: 'a0000004-0000-4000-8000-000000000004',
  assignmentDue: '77777777-7777-4777-8777-777777777777',
  assignmentOverdue: '88888888-8888-4888-8888-888888888888',
  assignmentClosed: '99999999-9999-4999-8999-999999999999',
  assignmentGroup: 'a0000005-0000-4000-8000-000000000005',
} as const;

export const studentUser: User = {
  id: IDS.aarav,
  fullName: 'Aarav Nair',
  email: 'aarav.nair@college.test',
  studentCode: '2023UCS1001',
  role: 'student',
  createdAt: '2026-11-01T09:00:00.000Z',
};

export const bhavnaUser: User = {
  ...studentUser,
  id: IDS.bhavna,
  fullName: 'Bhavna Rao',
  email: 'bhavna.rao@college.test',
  studentCode: '2023UCS1002',
};

export const professorUser: User = {
  id: IDS.professor,
  fullName: 'Dr. Meera Krishnan',
  email: 'professor@college.test',
  studentCode: null,
  role: 'professor',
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

export const course301: CourseRef = {
  id: IDS.cs301,
  code: 'CS301',
  title: 'Database Systems',
};
export const course302: CourseRef = {
  id: IDS.cs302,
  code: 'CS302',
  title: 'Web Engineering',
};
export const course303: CourseRef = {
  id: IDS.cs303,
  code: 'CS303',
  title: 'Operating Systems',
};

/* Student courses */

export const studentCourses: StudentCourse[] = [
  {
    ...course301,
    description: 'Relational design, SQL, normalisation and query performance.',
    professorId: IDS.professor,
    professorName: 'Dr. Meera Krishnan',
    assignmentCount: 3,
    acknowledgedCount: 1,
    pendingCount: 1,
    overduePendingCount: 1,
    completionPct: 33,
    group: { id: IDS.atlas, name: 'Atlas', isLeader: true },
  },
  {
    ...course302,
    description: 'Server-rendered and single-page applications with Node and React.',
    professorId: IDS.professor,
    professorName: 'Dr. Meera Krishnan',
    assignmentCount: 1,
    acknowledgedCount: 0,
    pendingCount: 1,
    overduePendingCount: 0,
    completionPct: 0,
    group: { id: IDS.atlasWeb, name: 'Atlas Web', isLeader: false },
  },
];

/* Student assignments */

export const studentAssignments: StudentAssignmentsResponse = {
  assignments: [
    {
      id: IDS.assignmentGroup,
      title: 'Group project proposal',
      dueDate: '2099-12-28T16:30:00.000Z',
      state: 'active',
      myStatus: 'pending',
      confirmedAt: null,
      isOverdue: false,
      submissionType: 'group',
      course: course302,
      groupProgress: { confirmed: 0, expected: 2, acknowledged: false, groupName: 'Atlas Web' },
    },
    {
      id: IDS.assignmentClosed,
      title: 'ER diagram and schema report',
      dueDate: '2026-12-18T16:30:00.000Z',
      state: 'closed',
      myStatus: 'submitted',
      confirmedAt: '2026-12-17T10:12:00.000Z',
      isOverdue: false,
      submissionType: 'individual',
      course: course301,
      groupProgress: null,
    },
    {
      id: IDS.assignmentOverdue,
      title: 'Normalisation worksheet',
      dueDate: '2026-12-20T16:30:00.000Z',
      state: 'closed',
      myStatus: 'pending',
      confirmedAt: null,
      isOverdue: true,
      submissionType: 'group',
      course: course301,
      groupProgress: { confirmed: 1, expected: 3, acknowledged: false, groupName: 'Atlas' },
    },
    {
      id: IDS.assignmentDue,
      title: 'Query performance memo',
      dueDate: '2099-12-23T16:30:00.000Z',
      state: 'active',
      myStatus: 'pending',
      confirmedAt: null,
      isOverdue: false,
      submissionType: 'individual',
      course: course301,
      groupProgress: null,
    },
  ],
  summary: { total: 4, submitted: 1, submittedLate: 0, pending: 2, overdue: 1 },
};

export function makeAssignments(
  overrides: Partial<StudentAssignmentsResponse> = {},
): StudentAssignmentsResponse {
  return { ...studentAssignments, ...overrides };
}

export const studentAssignmentsForCourse = (courseId: string): StudentAssignmentsResponse => {
  const assignments = studentAssignments.assignments.filter((item) => item.course.id === courseId);
  const submitted = assignments.filter((item) => item.myStatus === 'submitted').length;
  const submittedLate = assignments.filter((item) => item.myStatus === 'submitted_late').length;
  const overdue = assignments.filter((item) => item.isOverdue).length;
  return {
    assignments,
    summary: {
      total: assignments.length,
      submitted,
      submittedLate,
      pending: assignments.length - submitted - submittedLate - overdue,
      overdue,
    },
  };
};

/* Groups */

export const atlasGroup: Group = {
  id: IDS.atlas,
  name: 'Atlas',
  courseId: IDS.cs301,
  course: course301,
  leaderId: IDS.aarav,
  leaderName: 'Aarav Nair',
  createdAt: '2026-11-02T09:00:00.000Z',
  members: [
    {
      id: IDS.aarav,
      fullName: 'Aarav Nair',
      email: 'aarav.nair@college.test',
      studentCode: '2023UCS1001',
      isLeader: true,
      joinedAt: '2026-11-02T09:00:00.000Z',
    },
    {
      id: IDS.bhavna,
      fullName: 'Bhavna Rao',
      email: 'bhavna.rao@college.test',
      studentCode: '2023UCS1002',
      isLeader: false,
      joinedAt: '2026-11-03T09:00:00.000Z',
    },
    {
      id: IDS.chirag,
      fullName: 'Chirag Patel',
      email: 'chirag.patel@college.test',
      studentCode: '2023UCS1003',
      isLeader: false,
      joinedAt: '2026-11-04T09:00:00.000Z',
    },
  ],
};

export const atlasWebGroup: Group = {
  id: IDS.atlasWeb,
  name: 'Atlas Web',
  courseId: IDS.cs302,
  course: course302,
  leaderId: IDS.bhavna,
  leaderName: 'Bhavna Rao',
  createdAt: '2026-11-05T09:00:00.000Z',
  members: [
    {
      id: IDS.bhavna,
      fullName: 'Bhavna Rao',
      email: 'bhavna.rao@college.test',
      studentCode: '2023UCS1002',
      isLeader: true,
      joinedAt: '2026-11-05T09:00:00.000Z',
    },
    {
      id: IDS.aarav,
      fullName: 'Aarav Nair',
      email: 'aarav.nair@college.test',
      studentCode: '2023UCS1001',
      isLeader: false,
      joinedAt: '2026-11-06T09:00:00.000Z',
    },
  ],
};

/* Student assignment detail */

export const pendingAssignmentDetail: StudentAssignmentDetail = {
  id: IDS.assignmentDue,
  title: 'Query performance memo',
  description: 'Explain the query plan and propose one index.',
  dueDate: '2099-12-23T16:30:00.000Z',
  onedriveLink: 'https://1drv.ms/f/s!demo-link',
  state: 'active',
  submissionType: 'individual',
  course: { ...course301, professorName: 'Dr. Meera Krishnan' },
  myStatus: 'pending',
  confirmedAt: null,
  isOverdue: false,
  canAcknowledge: true,
  acknowledgeBlockedReason: null,
  group: null,
};

export const groupLeaderDetail: StudentAssignmentDetail = {
  ...pendingAssignmentDetail,
  id: IDS.assignmentGroup,
  title: 'Group project proposal',
  description: 'Submit a one-page proposal for your group project.',
  dueDate: '2099-12-28T16:30:00.000Z',
  submissionType: 'group',
  course: { ...course302, professorName: 'Dr. Meera Krishnan' },
  canAcknowledge: true,
  acknowledgeBlockedReason: null,
  group: {
    id: IDS.atlasWeb,
    name: 'Atlas Web',
    leaderId: IDS.aarav,
    leaderName: 'Aarav Nair',
    isLeader: true,
    acknowledged: false,
    acknowledgedAt: null,
    acknowledgedBy: null,
    acknowledgedByName: null,
    confirmed: 0,
    expected: 2,
    members: [
      {
        id: IDS.aarav,
        fullName: 'Aarav Nair',
        isYou: true,
        isLeader: true,
        confirmed: false,
        confirmedAt: null,
        timeliness: null,
      },
      {
        id: IDS.bhavna,
        fullName: 'Bhavna Rao',
        isYou: false,
        isLeader: false,
        confirmed: false,
        confirmedAt: null,
        timeliness: null,
      },
    ],
  },
};

export const groupMemberDetail: StudentAssignmentDetail = {
  ...groupLeaderDetail,
  canAcknowledge: false,
  acknowledgeBlockedReason: 'leader_only',
  group: {
    ...groupLeaderDetail.group!,
    leaderId: IDS.bhavna,
    leaderName: 'Bhavna Rao',
    isLeader: false,
    members: groupLeaderDetail.group!.members.map((member) => ({
      ...member,
      isLeader: member.id === IDS.bhavna,
      isYou: member.id === IDS.bhavna,
    })),
  },
};

export const groupAcknowledgedDetail: StudentAssignmentDetail = {
  ...groupLeaderDetail,
  myStatus: 'submitted',
  confirmedAt: '2026-12-21T09:15:00.000Z',
  canAcknowledge: false,
  acknowledgeBlockedReason: null,
  group: {
    ...groupLeaderDetail.group!,
    acknowledged: true,
    acknowledgedAt: '2026-12-21T09:15:00.000Z',
    acknowledgedBy: IDS.aarav,
    acknowledgedByName: 'Aarav Nair',
    confirmed: 2,
    expected: 2,
    members: groupLeaderDetail.group!.members.map((member) => ({
      ...member,
      confirmed: true,
      confirmedAt: '2026-12-21T09:15:00.000Z',
      timeliness: 'on_time',
    })),
  },
};

export const groupUngroupedDetail: StudentAssignmentDetail = {
  ...groupLeaderDetail,
  canAcknowledge: false,
  acknowledgeBlockedReason: 'group_required',
  group: null,
};

export const overdueAssignmentDetail: StudentAssignmentDetail = {
  ...pendingAssignmentDetail,
  id: IDS.assignmentOverdue,
  title: 'Normalisation worksheet',
  description: 'Normalise the schema up to third normal form and upload the PDF.',
  dueDate: '2026-12-20T16:30:00.000Z',
  state: 'closed',
  isOverdue: true,
  submissionType: 'group',
  group: {
    ...atlasGroup,
    isLeader: true,
    acknowledged: false,
    acknowledgedAt: null,
    acknowledgedBy: null,
    acknowledgedByName: null,
    confirmed: 0,
    expected: 3,
    members: atlasGroup.members.map((member) => ({
      id: member.id,
      fullName: member.fullName,
      isYou: member.id === IDS.aarav,
      isLeader: member.isLeader,
      confirmed: false,
      confirmedAt: null,
      timeliness: null,
    })),
  },
};

/* Professor courses */

export const professorCourses: ProfessorCourse[] = [
  {
    ...course301,
    description: 'Relational design, SQL, normalisation and query performance.',
    professorId: IDS.professor,
    professorName: 'Dr. Meera Krishnan',
    assignmentCount: 4,
    activeAssignmentCount: 2,
    studentCount: 6,
    groupCount: 2,
    acknowledgedCount: 10,
    expectedCount: 18,
    pendingCount: 8,
    overduePendingCount: 3,
    completionPct: 56,
  },
  {
    ...course302,
    description: 'Server-rendered and single-page applications with Node and React.',
    professorId: IDS.professor,
    professorName: 'Dr. Meera Krishnan',
    assignmentCount: 3,
    activeAssignmentCount: 1,
    studentCount: 5,
    groupCount: 2,
    acknowledgedCount: 9,
    expectedCount: 14,
    pendingCount: 5,
    overduePendingCount: 1,
    completionPct: 64,
  },
];

/* Professor overview */

export const professorOverview: ProfessorOverview = {
  counts: { courses: 2, students: 6, groups: 4, assignments: 7, activeAssignments: 3 },
  completion: { confirmed: 19, expected: 32, pct: 59 },
  dueSoon: [
    {
      id: IDS.assignmentDue,
      title: 'Query performance memo',
      course: course301,
      dueDate: '2099-12-23T16:30:00.000Z',
      pendingCount: 4,
      eligibleCount: 6,
    },
  ],
  attentionGroups: [
    {
      id: IDS.atlas,
      name: 'Atlas',
      courseCode: 'CS301',
      memberCount: 3,
      pendingCount: 5,
      overduePendingCount: 2,
    },
  ],
  recentConfirmations: [
    {
      submissionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      actorName: 'Lavanya Reddy',
      groupLabel: null,
      assignmentId: IDS.assignmentDue,
      assignmentTitle: 'Query performance memo',
      courseCode: 'CS301',
      confirmedAt: '2026-12-21T07:00:00.000Z',
      timeliness: 'on_time',
    },
    {
      submissionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      actorName: 'Aarav Nair',
      groupLabel: 'Atlas',
      assignmentId: IDS.assignmentOverdue,
      assignmentTitle: 'Normalisation worksheet',
      courseCode: 'CS301',
      confirmedAt: '2026-12-21T06:00:00.000Z',
      timeliness: 'late',
    },
  ],
};

/* Professor assignments */

export const professorAssignments: ProfessorAssignmentListItem[] = [
  {
    id: IDS.assignmentDue,
    title: 'Query performance memo',
    dueDate: '2099-12-23T16:30:00.000Z',
    state: 'active',
    submissionType: 'individual',
    course: course301,
    eligibleCount: 6,
    confirmedCount: 2,
    pendingCount: 4,
    overduePendingCount: 0,
    completionPct: 33,
    createdAt: '2026-12-10T09:00:00.000Z',
  },
  {
    id: IDS.assignmentOverdue,
    title: 'Normalisation worksheet',
    dueDate: '2026-12-20T16:30:00.000Z',
    state: 'closed',
    submissionType: 'group',
    course: course301,
    eligibleCount: 3,
    confirmedCount: 1,
    pendingCount: 2,
    overduePendingCount: 2,
    completionPct: 33,
    createdAt: '2026-12-08T09:00:00.000Z',
  },
  {
    id: IDS.assignmentGroup,
    title: 'Group project proposal',
    dueDate: '2099-12-28T16:30:00.000Z',
    state: 'active',
    submissionType: 'group',
    course: course302,
    eligibleCount: 2,
    confirmedCount: 1,
    pendingCount: 1,
    overduePendingCount: 0,
    completionPct: 50,
    createdAt: '2026-12-12T09:00:00.000Z',
  },
];

export const professorAssignmentDetail = (
  overrides: Partial<ProfessorAssignmentDetail> = {},
): ProfessorAssignmentDetail => ({
  id: IDS.assignmentOverdue,
  title: 'Normalisation worksheet',
  description: 'Normalise the schema up to third normal form and upload the PDF.',
  dueDate: '2026-12-20T16:30:00.000Z',
  onedriveLink: 'https://1drv.ms/f/s!demo-link',
  state: 'closed',
  submissionType: 'group',
  course: course301,
  createdAt: '2026-12-10T09:00:00.000Z',
  updatedAt: '2026-12-10T09:00:00.000Z',
  hasAcknowledgements: true,
  totalAcknowledgementCount: 1,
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
      leaderName: 'Aarav Nair',
      memberCount: 3,
      eligibleCount: 3,
      confirmedCount: 3,
      completionPct: 100,
      status: 'complete',
      acknowledgedAt: '2026-12-19T10:00:00.000Z',
      acknowledgedByName: 'Aarav Nair',
    },
    {
      groupId: IDS.bravo,
      name: 'Bravo',
      leaderName: 'Chirag Patel',
      memberCount: 3,
      eligibleCount: 3,
      confirmedCount: 0,
      completionPct: 0,
      status: 'not_started',
      acknowledgedAt: null,
      acknowledgedByName: null,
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

/* Professor groups */

export const professorGroup = (
  overrides: Partial<ProfessorGroupListItem> = {},
): ProfessorGroupListItem => ({
  id: IDS.atlas,
  name: 'Atlas',
  course: course301,
  leaderName: 'Aarav Nair',
  memberCount: 3,
  createdAt: '2026-11-02T09:00:00.000Z',
  expectedConfirmations: 4,
  confirmedCount: 3,
  pendingCount: 1,
  overduePendingCount: 1,
  completionPct: 75,
  members: [
    {
      id: IDS.aarav,
      fullName: 'Aarav Nair',
      email: 'aarav.nair@college.test',
      studentCode: '2023UCS1001',
      isLeader: true,
    },
    {
      id: IDS.bhavna,
      fullName: 'Bhavna Rao',
      email: 'bhavna.rao@college.test',
      studentCode: '2023UCS1002',
      isLeader: false,
    },
  ],
  ...overrides,
});

export const professorGroupsResponse: ProfessorGroupsResponse = {
  groups: [
    professorGroup(),
    professorGroup({
      id: IDS.atlasWeb,
      name: 'Atlas Web',
      course: course302,
      leaderName: 'Bhavna Rao',
      memberCount: 2,
      expectedConfirmations: 2,
      confirmedCount: 1,
      pendingCount: 1,
      overduePendingCount: 0,
      completionPct: 50,
    }),
  ],
};

/* Professor students */

export const professorStudentRow = (
  overrides: Partial<ProfessorStudentListItem> = {},
): ProfessorStudentListItem => ({
  id: IDS.aarav,
  fullName: 'Aarav Nair',
  studentCode: '2023UCS1001',
  email: 'aarav.nair@college.test',
  courseCount: 2,
  eligibleCount: 5,
  confirmedCount: 4,
  completionPct: 80,
  status: 'in_progress',
  ...overrides,
});

export const professorStudentsResponse = (
  data: ProfessorStudentListItem[] = [professorStudentRow()],
): ProfessorStudentsResponse => ({
  data,
  meta: { page: 1, limit: 20, total: data.length, totalPages: 1 },
});

export const professorStudentDetail: ProfessorStudentDetail = {
  student: {
    id: IDS.aarav,
    fullName: 'Aarav Nair',
    email: 'aarav.nair@college.test',
    studentCode: '2023UCS1001',
    createdAt: '2026-11-01T09:00:00.000Z',
    courseCount: 2,
    eligibleCount: 5,
    confirmedCount: 4,
    completionPct: 80,
  },
  groups: [
    { id: IDS.atlas, name: 'Atlas', course: course301, isLeader: true },
    { id: IDS.atlasWeb, name: 'Atlas Web', course: course302, isLeader: false },
  ],
  assignments: [
    {
      id: IDS.assignmentClosed,
      title: 'ER diagram and schema report',
      course: course301,
      submissionType: 'individual',
      dueDate: '2026-12-18T16:30:00.000Z',
      state: 'closed',
      status: 'confirmed',
      confirmedAt: '2026-12-17T10:12:00.000Z',
      timeliness: 'on_time',
    },
    {
      id: IDS.assignmentOverdue,
      title: 'Normalisation worksheet',
      course: course301,
      submissionType: 'group',
      dueDate: '2026-12-20T16:30:00.000Z',
      state: 'closed',
      status: 'overdue',
      confirmedAt: null,
      timeliness: null,
    },
  ],
};
