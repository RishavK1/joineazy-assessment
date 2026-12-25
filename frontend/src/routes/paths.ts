import type { Role } from '../lib/types';

export const paths = {
  home: '/',
  login: '/login',
  register: '/register',
  app: '/app',
  studentCourse: (courseId: string) => `/app/courses/${courseId}`,
  assignment: (id: string) => `/app/assignments/${id}`,
  group: '/app/group',
  groupForCourse: (courseId: string) => `/app/group?course=${courseId}`,
  professor: '/professor',
  professorCourse: (id: string) => `/professor/courses/${id}`,
  professorAssignments: '/professor/assignments',
  professorAssignmentNew: '/professor/assignments/new',
  professorAssignmentNewForCourse: (courseId: string) =>
    `/professor/assignments/new?courseId=${courseId}`,
  professorAssignment: (id: string) => `/professor/assignments/${id}`,
  professorAssignmentEdit: (id: string) => `/professor/assignments/${id}/edit`,
  professorGroups: '/professor/groups',
  professorStudents: '/professor/students',
  professorStudent: (id: string) => `/professor/students/${id}`,
  forbidden: '/forbidden',
} as const;

export function homeForRole(role: Role): string {
  return role === 'professor' ? paths.professor : paths.app;
}

/**
 * A10: only same-origin relative paths are honoured after sign in. Anything
 * else (absolute URLs, protocol-relative `//host`, backslash tricks) is dropped.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  if (next === paths.login || next === paths.register) return null;
  return next;
}

/**
 * Drops a post-login return path that belongs to the other role, so switching
 * accounts in the same browser never lands on a forbidden screen.
 */
export function nextForRole(role: Role, next: string | null | undefined): string | null {
  const candidate = safeNext(next);
  if (!candidate) return null;
  const [pathname] = candidate.split(/[?#]/);
  const isProfessorPath =
    pathname === paths.professor || (pathname ?? '').startsWith(`${paths.professor}/`);
  const isStudentPath = pathname === paths.app || (pathname ?? '').startsWith(`${paths.app}/`);
  if (isProfessorPath) return role === 'professor' ? candidate : null;
  if (isStudentPath) return role === 'student' ? candidate : null;
  return candidate;
}
