import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, withQuery } from '../lib/api';
import type {
  AddedMember,
  AdminAssignmentResponse,
  AdminAssignmentsResponse,
  AdminGroupsResponse,
  AdminOverview,
  AdminStudentDetail,
  AdminStudentsQuery,
  AdminStudentsResponse,
  AssignmentGroupsTargetInput,
  ConfirmSubmissionResponse,
  CreateAssignmentInput,
  DeleteAssignmentResponse,
  DeleteGroupResponse,
  LeaveGroupResponse,
  StudentAssignmentDetail,
  StudentAssignmentsResponse,
  UpdateAssignmentInput,
} from '../lib/types';
import type { Group } from '../lib/types';

export const queryKeys = {
  groupMe: ['groups', 'me'] as const,
  studentAssignments: ['assignments', 'list'] as const,
  studentAssignment: (id: string) => ['assignments', 'detail', id] as const,
  adminOverview: ['admin', 'overview'] as const,
  adminGroups: ['admin', 'groups'] as const,
  adminAssignments: ['admin', 'assignments'] as const,
  adminAssignment: (id: string) => ['admin', 'assignments', id] as const,
  adminStudents: (params: AdminStudentsQuery) => ['admin', 'students', params] as const,
  adminStudent: (id: string) => ['admin', 'students', id] as const,
};

/* Student: assignments */

export function useStudentAssignments() {
  return useQuery({
    queryKey: queryKeys.studentAssignments,
    queryFn: () => api<StudentAssignmentsResponse>('/assignments'),
  });
}

export function useStudentAssignment(id: string) {
  return useQuery({
    queryKey: queryKeys.studentAssignment(id),
    queryFn: () => api<{ assignment: StudentAssignmentDetail }>(`/assignments/${id}`),
    select: (data) => data.assignment,
  });
}

export function useConfirmSubmission(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<ConfirmSubmissionResponse>(`/assignments/${id}/confirm`, { method: 'POST' }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.groupMe }),
        queryClient.invalidateQueries({ queryKey: ['assignments'] }),
        queryClient.invalidateQueries({ queryKey: ['admin'] }),
      ]);
    },
  });
}

/* Student: group */

export function useGroupMe() {
  return useQuery({
    queryKey: queryKeys.groupMe,
    queryFn: () => api<{ group: Group | null }>('/groups/me'),
    select: (data) => data.group,
  });
}

function useInvalidateStudentData() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.groupMe }),
      queryClient.invalidateQueries({ queryKey: ['assignments'] }),
      queryClient.invalidateQueries({ queryKey: ['admin'] }),
    ]);
  };
}

export function useCreateGroup() {
  const invalidate = useInvalidateStudentData();
  return useMutation({
    mutationFn: (name: string) =>
      api<{ group: Group }>('/groups', { method: 'POST', body: { name } }),
    onSuccess: invalidate,
  });
}

export function useRenameGroup(id: string) {
  const invalidate = useInvalidateStudentData();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api<{ group: Group }>(`/groups/${id}`, { method: 'PATCH', body: { name } }),
    onSuccess: async (data) => {
      queryClient.setQueryData<Group | null>(queryKeys.groupMe, (current) =>
        current ? { ...current, ...data.group } : current,
      );
      await invalidate();
    },
  });
}

export function useAddMember(groupId: string) {
  const invalidate = useInvalidateStudentData();
  return useMutation({
    mutationFn: (identifier: string) =>
      api<{ member: AddedMember }>(`/groups/${groupId}/members`, {
        method: 'POST',
        body: { identifier },
      }),
    onSuccess: invalidate,
  });
}

export function useRemoveMember(groupId: string) {
  const invalidate = useInvalidateStudentData();
  return useMutation({
    mutationFn: (studentId: string) =>
      api<{ removedStudentId: string }>(`/groups/${groupId}/members/${studentId}`, {
        method: 'DELETE',
      }),
    onSuccess: invalidate,
  });
}

export function useLeaveGroup(groupId: string) {
  const invalidate = useInvalidateStudentData();
  return useMutation({
    mutationFn: () => api<LeaveGroupResponse>(`/groups/${groupId}/leave`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useDeleteGroup(groupId: string) {
  const invalidate = useInvalidateStudentData();
  return useMutation({
    mutationFn: () => api<DeleteGroupResponse>(`/groups/${groupId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

/* Admin */

export function useAdminOverview() {
  return useQuery({
    queryKey: queryKeys.adminOverview,
    queryFn: () => api<AdminOverview>('/admin/overview'),
  });
}

export function useAdminGroups() {
  return useQuery({
    queryKey: queryKeys.adminGroups,
    queryFn: () => api<AdminGroupsResponse>('/admin/groups'),
    select: (data) => data.groups,
  });
}

export function useAdminAssignments() {
  return useQuery({
    queryKey: queryKeys.adminAssignments,
    queryFn: () => api<AdminAssignmentsResponse>('/assignments'),
    select: (data) => data.assignments,
  });
}

export function useAdminAssignment(id: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.adminAssignment(id),
    queryFn: () => api<AdminAssignmentResponse>(`/assignments/${id}`),
    select: (data) => data.assignment,
    enabled: options.enabled ?? true,
  });
}

function useInvalidateAssignments() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['assignments'] }),
      queryClient.invalidateQueries({ queryKey: ['admin'] }),
    ]);
  };
}

export function useCreateAssignment() {
  const invalidate = useInvalidateAssignments();
  return useMutation({
    mutationFn: (input: CreateAssignmentInput) =>
      api<AdminAssignmentResponse>('/assignments', { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateAssignment(id: string) {
  const invalidate = useInvalidateAssignments();
  return useMutation({
    mutationFn: (input: UpdateAssignmentInput) =>
      api<AdminAssignmentResponse>(`/assignments/${id}`, { method: 'PATCH', body: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteAssignment(id: string) {
  const invalidate = useInvalidateAssignments();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<DeleteAssignmentResponse>(`/assignments/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: queryKeys.adminAssignment(id) });
      await invalidate();
    },
  });
}

export function useAdminStudents(params: AdminStudentsQuery) {
  return useQuery({
    queryKey: queryKeys.adminStudents(params),
    queryFn: () =>
      api<AdminStudentsResponse>(
        withQuery('/admin/students', {
          search: params.search,
          groupId: params.groupId,
          status: params.status,
          page: params.page,
          limit: params.limit,
        }),
      ),
    placeholderData: (previous) => previous,
  });
}

export function useAdminStudentDetail(id: string) {
  return useQuery({
    queryKey: queryKeys.adminStudent(id),
    queryFn: () => api<AdminStudentDetail>(`/admin/students/${id}`),
  });
}

export type { AssignmentGroupsTargetInput };
