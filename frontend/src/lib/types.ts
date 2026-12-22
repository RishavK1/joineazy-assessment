export type Role = 'student' | 'admin';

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

/* Groups */

export interface GroupMember {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
  isOwner: boolean;
  joinedAt: string;
}

export interface Group {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
  targetedAssignmentCount: number;
  confirmedOnTargetedCount: number;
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
  newOwnerId: string | null;
  releasedAssignmentCount: number;
  releasedConfirmationCount: number;
}

export interface DeleteGroupResponse {
  deletedGroupId: string;
  releasedAssignmentCount: number;
  releasedConfirmationCount: number;
}

/* Assignments */

export type TargetType = 'all' | 'groups';
export type AssignmentState = 'active' | 'closed';
export type Timeliness = 'on_time' | 'late';

export type StudentAssignmentStatus = 'pending' | 'submitted' | 'submitted_late';

export interface StudentAssignmentListItem {
  id: string;
  title: string;
  dueDate: string;
  state: AssignmentState;
  myStatus: StudentAssignmentStatus;
  confirmedAt: string | null;
  isOverdue: boolean;
  targetType: TargetType;
  groupProgress: { confirmed: number; expected: number } | null;
}

export interface StudentAssignmentsResponse {
  assignments: StudentAssignmentListItem[];
  hiddenCount: number;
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
  targetType: TargetType;
  targetGroupName: string | null;
  myStatus: StudentAssignmentStatus;
  confirmedAt: string | null;
  isOverdue: boolean;
  group: null | {
    id: string;
    name: string;
    confirmed: number;
    expected: number;
    members: StudentGroupMemberRoll[];
  };
}

export interface AdminAssignmentListItem {
  id: string;
  title: string;
  dueDate: string;
  state: AssignmentState;
  targetType: TargetType;
  targetGroupCount: number;
  targetGroupNames: string[];
  eligibleCount: number;
  confirmedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  createdAt: string;
}

export interface AdminAssignmentsResponse {
  assignments: AdminAssignmentListItem[];
}

export type GroupRollStatus = 'complete' | 'in_progress' | 'not_started' | 'none';
export type StudentProgressStatus = 'confirmed' | 'confirmed_late' | 'pending' | 'overdue';

export interface AdminAssignmentDetail {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  state: AssignmentState;
  targetType: TargetType;
  createdAt: string;
  updatedAt: string;
  targets: {
    type: TargetType;
    groups: Array<{ id: string; name: string; memberCount: number; confirmedCount: number }>;
  };
  groupConfirmations: Array<{ groupId: string; confirmedCount: number }>;
  totalConfirmationCount: number;
  summary: {
    eligibleCount: number;
    confirmedCount: number;
    pendingCount: number;
    lateCount: number;
    overduePendingCount: number;
    completionPct: number;
  };
  byGroup: Array<{
    groupId: string;
    name: string;
    memberCount: number;
    eligibleCount: number;
    confirmedCount: number;
    completionPct: number;
    status: GroupRollStatus;
  }>;
  byStudent: Array<{
    id: string;
    fullName: string;
    studentCode: string | null;
    email: string;
    groupId: string | null;
    groupName: string | null;
    status: StudentProgressStatus;
    confirmedAt: string | null;
    timeliness: Timeliness | null;
  }>;
}

export interface AdminAssignmentResponse {
  assignment: AdminAssignmentDetail;
}

export interface AssignmentTargetInput {
  type: 'all';
}

export interface AssignmentGroupsTargetInput {
  type: 'groups';
  groupIds: string[];
}

export interface CreateAssignmentInput {
  title: string;
  description: string;
  dueDate: string;
  onedriveLink: string;
  target: AssignmentTargetInput | AssignmentGroupsTargetInput;
}

export type UpdateAssignmentInput = Partial<CreateAssignmentInput>;

export interface DeleteAssignmentResponse {
  deletedId: string;
  deletedConfirmations: number;
}

export interface ConfirmSubmissionResponse {
  submission: {
    assignmentId: string;
    confirmedAt: string;
    timeliness: Timeliness;
  };
}

/* Admin analytics */

export interface AdminOverview {
  counts: {
    students: number;
    groups: number;
    assignments: number;
    activeAssignments: number;
  };
  completion: { confirmed: number; expected: number; pct: number };
  dueSoon: Array<{
    id: string;
    title: string;
    dueDate: string;
    pendingCount: number;
    eligibleCount: number;
  }>;
  attentionGroups: Array<{
    id: string;
    name: string;
    memberCount: number;
    pendingCount: number;
    overduePendingCount: number;
  }>;
  recentConfirmations: Array<{
    submissionId: string;
    studentName: string;
    assignmentId: string;
    assignmentTitle: string;
    confirmedAt: string;
    timeliness: Timeliness;
  }>;
}

export interface AdminGroupMember {
  id: string;
  fullName: string;
  email: string;
  studentCode: string | null;
}

export interface AdminGroupListItem {
  id: string;
  name: string;
  ownerName: string;
  memberCount: number;
  createdAt: string;
  targetedAssignmentCount: number;
  expectedConfirmations: number;
  confirmedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  members: AdminGroupMember[];
}

export interface AdminGroupsResponse {
  groups: AdminGroupListItem[];
}

export type StudentListStatus = 'complete' | 'in_progress' | 'not_started' | 'no_assignments';

export interface AdminStudentListItem {
  id: string;
  fullName: string;
  studentCode: string | null;
  email: string;
  groupId: string | null;
  groupName: string | null;
  eligibleCount: number;
  confirmedCount: number;
  completionPct: number;
  status: StudentListStatus;
}

export interface AdminStudentsQuery {
  search?: string;
  groupId?: string;
  status?: StudentListStatus;
  page?: number;
  limit?: number;
}

export interface AdminStudentsResponse {
  data: AdminStudentListItem[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface AdminStudentDetail {
  student: {
    id: string;
    fullName: string;
    email: string;
    studentCode: string | null;
    createdAt: string;
    group: { id: string; name: string } | null;
    eligibleCount: number;
    confirmedCount: number;
    completionPct: number;
  };
  assignments: Array<{
    id: string;
    title: string;
    dueDate: string;
    state: AssignmentState;
    targetType: TargetType;
    status: StudentProgressStatus;
    confirmedAt: string | null;
    timeliness: Timeliness | null;
  }>;
}
