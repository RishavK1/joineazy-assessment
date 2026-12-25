export type Role = 'student' | 'professor';

export interface User {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  role: Role;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface MeResponse {
  user: User;
}

export interface RegisterInput {
  fullName: string;
  email: string;
  studentCode: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

/* Shared */

export interface CourseRef {
  id: string;
  code: string;
  title: string;
}

export type SubmissionType = 'individual' | 'group';
export type AssignmentState = 'active' | 'closed';
export type Timeliness = 'on_time' | 'late';
export type StudentAssignmentStatus = 'pending' | 'submitted' | 'submitted_late';
export type GroupRollStatus = 'complete' | 'in_progress' | 'not_started' | 'none';
export type StudentProgressStatus = 'confirmed' | 'confirmed_late' | 'pending' | 'overdue';
export type StudentListStatus = 'complete' | 'in_progress' | 'not_started' | 'no_assignments';

/* Courses */

export interface StudentCourse {
  id: string;
  code: string;
  title: string;
  description: string;
  professorId: string;
  professorName: string;
  assignmentCount: number;
  acknowledgedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  group: { id: string; name: string; isLeader: boolean } | null;
}

export interface ProfessorCourse {
  id: string;
  code: string;
  title: string;
  description: string;
  professorId: string;
  professorName: string;
  assignmentCount: number;
  activeAssignmentCount: number;
  studentCount: number;
  groupCount: number;
  acknowledgedCount: number;
  expectedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
}

export type Course = StudentCourse | ProfessorCourse;

/* Groups */

export interface GroupMember {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  isLeader: boolean;
  joinedAt: string;
}

export interface Group {
  id: string;
  name: string;
  courseId: string;
  course: CourseRef;
  leaderId: string;
  leaderName: string;
  createdAt: string;
  members: GroupMember[];
}

export interface AddedMember {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  joinedAt: string;
}

export interface LeaveGroupResponse {
  left: true;
  groupDeleted: boolean;
  newLeaderId: string | null;
}

export interface DeleteGroupResponse {
  deletedGroupId: string;
}

/* Student assignments */

export interface StudentAssignmentListItem {
  id: string;
  title: string;
  dueDate: string;
  state: AssignmentState;
  myStatus: StudentAssignmentStatus;
  confirmedAt: string | null;
  isOverdue: boolean;
  submissionType: SubmissionType;
  course: CourseRef;
  groupProgress: {
    confirmed: number;
    expected: number;
    acknowledged: boolean;
    groupName: string;
  } | null;
}

export interface StudentAssignmentsResponse {
  assignments: StudentAssignmentListItem[];
  summary: {
    total: number;
    submitted: number;
    submittedLate: number;
    pending: number;
    overdue: number;
  };
}

export interface StudentGroupMemberRoll {
  id: string;
  fullName: string;
  isYou: boolean;
  isLeader: boolean;
  confirmed: boolean;
  confirmedAt: string | null;
  timeliness: Timeliness | null;
}

export interface StudentAssignmentDetail {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  state: AssignmentState;
  submissionType: SubmissionType;
  course: CourseRef & { professorName: string };
  myStatus: StudentAssignmentStatus;
  confirmedAt: string | null;
  isOverdue: boolean;
  canAcknowledge: boolean;
  acknowledgeBlockedReason: 'leader_only' | 'group_required' | null;
  group: null | {
    id: string;
    name: string;
    leaderId: string;
    leaderName: string;
    isLeader: boolean;
    acknowledged: boolean;
    acknowledgedAt: string | null;
    acknowledgedBy: string | null;
    acknowledgedByName: string | null;
    confirmed: number;
    expected: number;
    members: StudentGroupMemberRoll[];
  };
}

/* Professor assignments */

export interface ProfessorAssignmentListItem {
  id: string;
  title: string;
  dueDate: string;
  state: AssignmentState;
  submissionType: SubmissionType;
  course: CourseRef;
  eligibleCount: number;
  confirmedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  createdAt: string;
}

export interface ProfessorAssignmentsResponse {
  assignments: ProfessorAssignmentListItem[];
}

export interface ProfessorGroupProgressRow {
  groupId: string;
  name: string;
  leaderName: string;
  memberCount: number;
  eligibleCount: number;
  confirmedCount: number;
  completionPct: number;
  status: GroupRollStatus;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
}

export interface ProfessorStudentProgressRow {
  id: string;
  fullName: string;
  studentCode: string | null;
  email: string;
  groupId: string | null;
  groupName: string | null;
  status: StudentProgressStatus;
  confirmedAt: string | null;
  timeliness: Timeliness | null;
}

export interface ProfessorAssignmentDetail {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  state: AssignmentState;
  submissionType: SubmissionType;
  course: CourseRef;
  createdAt: string;
  updatedAt: string;
  hasAcknowledgements: boolean;
  totalAcknowledgementCount: number;
  summary: {
    eligibleCount: number;
    confirmedCount: number;
    pendingCount: number;
    lateCount: number;
    overduePendingCount: number;
    completionPct: number;
  };
  byGroup: ProfessorGroupProgressRow[];
  byStudent: ProfessorStudentProgressRow[];
}

export interface ProfessorAssignmentResponse {
  assignment: ProfessorAssignmentDetail;
}

export interface CreateAssignmentInput {
  courseId: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  submissionType: SubmissionType;
}

export type UpdateAssignmentInput = Partial<CreateAssignmentInput>;

export interface DeleteAssignmentResponse {
  deletedId: string;
  deletedAcknowledgements: number;
}

export interface ConfirmSubmissionResponse {
  submission: {
    assignmentId: string;
    confirmedAt: string;
    timeliness: Timeliness;
    submissionType: SubmissionType;
    groupId: string | null;
    affectedStudentIds: string[];
  };
}

/* Professor analytics */

export interface ProfessorOverview {
  counts: {
    courses: number;
    students: number;
    groups: number;
    assignments: number;
    activeAssignments: number;
  };
  completion: { confirmed: number; expected: number; pct: number };
  dueSoon: Array<{
    id: string;
    title: string;
    course: CourseRef;
    dueDate: string;
    pendingCount: number;
    eligibleCount: number;
  }>;
  attentionGroups: Array<{
    id: string;
    name: string;
    courseCode: string;
    memberCount: number;
    pendingCount: number;
    overduePendingCount: number;
  }>;
  recentConfirmations: Array<{
    submissionId: string;
    actorName: string;
    groupLabel: string | null;
    assignmentId: string;
    assignmentTitle: string;
    courseCode: string;
    confirmedAt: string;
    timeliness: Timeliness;
  }>;
}

export interface ProfessorGroupMember {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  isLeader: boolean;
}

export interface ProfessorGroupListItem {
  id: string;
  name: string;
  course: CourseRef;
  leaderName: string;
  memberCount: number;
  createdAt: string;
  expectedConfirmations: number;
  confirmedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  members: ProfessorGroupMember[];
}

export interface ProfessorGroupsResponse {
  groups: ProfessorGroupListItem[];
}

export interface ProfessorStudentListItem {
  id: string;
  fullName: string;
  studentCode: string | null;
  email: string;
  courseCount: number;
  eligibleCount: number;
  confirmedCount: number;
  completionPct: number;
  status: StudentListStatus;
}

export interface ProfessorStudentsQuery {
  search?: string;
  courseId?: string;
  status?: StudentListStatus;
  page?: number;
  limit?: number;
}

export interface ProfessorStudentsResponse {
  data: ProfessorStudentListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface ProfessorStudentDetail {
  student: {
    id: string;
    fullName: string;
    email: string;
    studentCode: string | null;
    createdAt: string;
    courseCount: number;
    eligibleCount: number;
    confirmedCount: number;
    completionPct: number;
  };
  groups: Array<{ id: string; name: string; course: CourseRef; isLeader: boolean }>;
  assignments: Array<{
    id: string;
    title: string;
    course: CourseRef;
    submissionType: SubmissionType;
    dueDate: string;
    state: AssignmentState;
    status: StudentProgressStatus;
    confirmedAt: string | null;
    timeliness: Timeliness | null;
  }>;
}
