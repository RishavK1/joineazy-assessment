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
  overview(): Promise<AdminOverview>;
  groups(): Promise<AdminGroupListItem[]>;
  students(query: StudentsQuery): Promise<StudentsPage>;
  studentDetail(studentId: string): Promise<AdminStudentDetail>;
}

export function createAnalyticsService(deps: { pool: Pool }): AnalyticsService {
  const { pool } = deps;

  return {
    overview() {
      return getAdminOverview(pool);
    },

    groups() {
      return listAdminGroups(pool);
    },

    students(query) {
      return listAdminStudents(pool, query);
    },

    async studentDetail(studentId) {
      const detail = await getAdminStudentDetail(pool, studentId);
      if (!detail) {
        throw AppError.notFound('STUDENT_NOT_FOUND', 'This student could not be found.');
      }
      return detail;
    },
  };
}
