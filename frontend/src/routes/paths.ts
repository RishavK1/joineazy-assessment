import type { Role } from '../lib/types';

export const paths = {
  home: '/',
  login: '/login',
  register: '/register',
  app: '/app',
  assignment: (id: string) => `/app/assignments/${id}`,
  group: '/app/group',
  admin: '/admin',
  adminAssignments: '/admin/assignments',
  adminAssignmentNew: '/admin/assignments/new',
  adminAssignment: (id: string) => `/admin/assignments/${id}`,
  adminAssignmentEdit: (id: string) => `/admin/assignments/${id}/edit`,
  adminGroups: '/admin/groups',
  adminStudents: '/admin/students',
  adminStudent: (id: string) => `/admin/students/${id}`,
  forbidden: '/forbidden',
} as const;

export function homeForRole(role: Role): string {
  return role === 'admin' ? paths.admin : paths.app;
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
