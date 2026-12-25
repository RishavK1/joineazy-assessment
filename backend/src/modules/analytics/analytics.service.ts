import type { Pool } from 'pg';
import { AppError } from '../../lib/errors.js';
import {
  getAdminOverview,
  getAdminStudentDetail,
  listAdminGroups,
  listAdminStudents,
  type AdminGroupListItem,
  type AdminOverview,
  type AdminStudentDetail,
  type StudentsPage,
} from './analytics.repository.js';
import type { StudentsQuery } from './analytics.schemas.js';

export interface AnalyticsService {
  overview(professorId: string): Promise<AdminOverview>;
  groups(professorId: string, courseId?: string): Promise<AdminGroupListItem[]>;
  students(professorId: string, query: StudentsQuery): Promise<StudentsPage>;
  studentDetail(professorId: string, studentId: string): Promise<AdminStudentDetail>;
}

export function createAnalyticsService(deps: { pool: Pool }): AnalyticsService {
  const { pool } = deps;

  return {
    overview(professorId) {
      return getAdminOverview(pool, professorId);
    },

    groups(professorId, courseId) {
      return listAdminGroups(pool, professorId, courseId ?? null);
    },

    students(professorId, query) {
      return listAdminStudents(pool, professorId, query);
    },

    async studentDetail(professorId, studentId) {
      const detail = await getAdminStudentDetail(pool, professorId, studentId);
      if (!detail) {
        throw AppError.notFound('STUDENT_NOT_FOUND', 'This student could not be found.');
      }
      return detail;
    },
  };
}
