import type { Pool } from 'pg';
import { AppError } from '../../lib/errors.js';
import type { Role } from '../../lib/jwt.js';
import {
  findCourseForProfessor,
  findCourseForStudent,
  listCoursesForProfessor,
  listCoursesForStudent,
  type ProfessorCourseSummary,
  type StudentCourseSummary,
} from './courses.repository.js';

const COURSE_NOT_FOUND = 'This course is not available.';

export interface CourseService {
  list(role: Role, userId: string): Promise<StudentCourseSummary[] | ProfessorCourseSummary[]>;
  detail(
    role: Role,
    userId: string,
    courseId: string,
  ): Promise<StudentCourseSummary | ProfessorCourseSummary>;
}

export function createCourseService(deps: { pool: Pool }): CourseService {
  const { pool } = deps;
  return {
    list(role, userId) {
      return role === 'professor'
        ? listCoursesForProfessor(pool, userId)
        : listCoursesForStudent(pool, userId);
    },

    async detail(role, userId, courseId) {
      const course =
        role === 'professor'
          ? await findCourseForProfessor(pool, userId, courseId)
          : await findCourseForStudent(pool, userId, courseId);
      if (!course) {
        throw AppError.notFound('COURSE_NOT_FOUND', COURSE_NOT_FOUND);
      }
      return course;
    },
  };
}
