import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, withQuery } from '../lib/api';
import type {
  AddedMember,
  ConfirmSubmissionResponse,
  Course,
  CreateAssignmentInput,
  DeleteAssignmentResponse,
  DeleteGroupResponse,
  Group,
  LeaveGroupResponse,
  ProfessorAssignmentDetail,
  ProfessorAssignmentResponse,
  ProfessorAssignmentsResponse,
  ProfessorCourse,
  ProfessorGroupsResponse,
  ProfessorOverview,
  ProfessorStudentDetail,
  ProfessorStudentsQuery,
  ProfessorStudentsResponse,
  StudentAssignmentDetail,
  StudentAssignmentsResponse,
  StudentCourse,
  UpdateAssignmentInput,
} from '../lib/types';

export const queryKeys = {
  courses: ['courses'] as const,
  course: (id: string) => ['courses', id] as const,
  groupMe: (courseId?: string) => ['groups', 'me', courseId ?? 'all'] as const,
  studentAssignments: (courseId?: string) => ['assignments', 'student', courseId ?? 'all'] as const,
  studentAssignment: (id: string) => ['assignments', 'detail', id] as const,
  professorOverview: ['professor', 'overview'] as const,
  professorGroups: (courseId?: string) => ['professor', 'groups', courseId ?? 'all'] as const,
  professorAssignments: (courseId?: string) =>
    ['professor', 'assignments', courseId ?? 'all'] as const,
  professorAssignment: (id: string) => ['professor', 'assignments', id] as const,
  professorStudents: (params: ProfessorStudentsQuery) => ['professor', 'students', params] as const,
  professorStudent: (id: string) => ['professor', 'students', id] as const,
};

function useInvalidateAll() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['courses'] }),
      queryClient.invalidateQueries({ queryKey: ['groups'] }),
      queryClient.invalidateQueries({ queryKey: ['assignments'] }),
      queryClient.invalidateQueries({ queryKey: ['professor'] }),
    ]);
  };
}

/* Courses */

export function useStudentCourses() {
  return useQuery({
    queryKey: queryKeys.courses,
    queryFn: () => api<{ courses: StudentCourse[] }>('/courses'),
    select: (data) => data.courses,
  });
}

export function useProfessorCourses() {
  return useQuery({
    queryKey: queryKeys.courses,
    queryFn: () => api<{ courses: ProfessorCourse[] }>('/courses'),
    select: (data) => data.courses,
  });
}

export function useCourse(id: string) {
  return useQuery({
    queryKey: queryKeys.course(id),
    queryFn: () => api<{ course: Course }>(`/courses/${id}`),
    select: (data) => data.course,
  });
}

/* Student: assignments */

export function useStudentAssignments(courseId?: string) {
  return useQuery({
    queryKey: queryKeys.studentAssignments(courseId),
    queryFn: () => api<StudentAssignmentsResponse>(withQuery('/assignments', { courseId })),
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
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: () =>
      api<ConfirmSubmissionResponse>(`/assignments/${id}/confirm`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

/* Student: groups */

export function useGroupMe(courseId?: string) {
  return useQuery({
    queryKey: queryKeys.groupMe(courseId),
    queryFn: () => api<{ groups: Group[] }>(withQuery('/groups/me', { courseId })),
    select: (data) => data.groups,
  });
}

export function useCreateGroup() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: { courseId: string; name: string }) =>
      api<{ group: Group }>('/groups', { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useRenameGroup(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (name: string) =>
      api<{ group: Group }>(`/groups/${id}`, { method: 'PATCH', body: { name } }),
    onSuccess: invalidate,
  });
}

export function useAddMember(groupId: string) {
  const invalidate = useInvalidateAll();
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
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (studentId: string) =>
      api<{ removedStudentId: string }>(`/groups/${groupId}/members/${studentId}`, {
        method: 'DELETE',
      }),
    onSuccess: invalidate,
  });
}

export function useLeaveGroup(groupId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: () => api<LeaveGroupResponse>(`/groups/${groupId}/leave`, { method: 'POST' }),
    onSuccess: invalidate,
  });
}

export function useDeleteGroup(groupId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: () => api<DeleteGroupResponse>(`/groups/${groupId}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

/* Professor */

export function useProfessorOverview() {
  return useQuery({
    queryKey: queryKeys.professorOverview,
    queryFn: () => api<ProfessorOverview>('/professor/overview'),
  });
}

export function useProfessorGroups(courseId?: string) {
  return useQuery({
    queryKey: queryKeys.professorGroups(courseId),
    queryFn: () => api<ProfessorGroupsResponse>(withQuery('/professor/groups', { courseId })),
    select: (data) => data.groups,
  });
}

export function useProfessorAssignments(courseId?: string) {
  return useQuery({
    queryKey: queryKeys.professorAssignments(courseId),
    queryFn: () => api<ProfessorAssignmentsResponse>(withQuery('/assignments', { courseId })),
    select: (data) => data.assignments,
  });
}

export function useProfessorAssignment(id: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.professorAssignment(id),
    queryFn: () => api<ProfessorAssignmentResponse>(`/assignments/${id}`),
    select: (data) => data.assignment,
    enabled: options.enabled ?? true,
  });
}

export function useCreateAssignment() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: CreateAssignmentInput) =>
      api<ProfessorAssignmentResponse>('/assignments', { method: 'POST', body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateAssignment(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (input: UpdateAssignmentInput) =>
      api<ProfessorAssignmentResponse>(`/assignments/${id}`, { method: 'PATCH', body: input }),
    onSuccess: invalidate,
  });
}

export function useDeleteAssignment(id: string) {
  const invalidate = useInvalidateAll();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api<DeleteAssignmentResponse>(`/assignments/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: queryKeys.professorAssignment(id) });
      await invalidate();
    },
  });
}

export function useProfessorStudents(params: ProfessorStudentsQuery) {
  return useQuery({
    queryKey: queryKeys.professorStudents(params),
    queryFn: () =>
      api<ProfessorStudentsResponse>(
        withQuery('/professor/students', {
          search: params.search,
          courseId: params.courseId,
          status: params.status,
          page: params.page,
          limit: params.limit,
        }),
      ),
    placeholderData: (previous) => previous,
  });
}

export function useProfessorStudentDetail(id: string) {
  return useQuery({
    queryKey: queryKeys.professorStudent(id),
    queryFn: () => api<ProfessorStudentDetail>(`/professor/students/${id}`),
  });
}

export type { ProfessorAssignmentDetail };
