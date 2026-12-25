import type { Pool } from 'pg';
import { withTransaction, type Queryable } from '../../db/query.js';
import { AppError } from '../../lib/errors.js';
import {
  assignmentHasAcknowledgements,
  buildAdminAssignmentDetail,
  countAcknowledgementsForAssignment,
  deleteAssignmentRow,
  findAssignmentForStudent,
  hasMinimumLeadTime,
  insertAssignment,
  listAssignmentsForAdmin,
  listAssignmentsForStudent,
  lockAssignmentRow,
  professorTeachesCourse,
  updateAssignmentFields,
  type AdminAssignmentDetail,
  type AdminAssignmentListItem,
  type StudentAssignmentDetail,
} from './assignments.repository.js';
import type { CreateAssignmentInput, UpdateAssignmentInput } from './assignments.schemas.js';

const ASSIGNMENT_NOT_FOUND = 'This assignment is no longer available.';

async function assertDueDateInFuture(db: Queryable, dueDate: Date): Promise<void> {
  const allowed = await hasMinimumLeadTime(db, dueDate);
  if (!allowed) {
    throw AppError.validation({ dueDate: 'Choose a due date at least a minute from now.' });
  }
}

async function assertCourseOwned(
  db: Queryable,
  professorId: string,
  courseId: string,
): Promise<void> {
  if (!(await professorTeachesCourse(db, professorId, courseId))) {
    throw AppError.validation({ courseId: 'Choose a course you teach.' });
  }
}

export interface AssignmentService {
  listForStudent(
    studentId: string,
    courseId?: string,
  ): ReturnType<typeof listAssignmentsForStudent>;
  detailForStudent(studentId: string, assignmentId: string): Promise<StudentAssignmentDetail>;
  listForProfessor(professorId: string, courseId?: string): Promise<AdminAssignmentListItem[]>;
  detailForProfessor(professorId: string, assignmentId: string): Promise<AdminAssignmentDetail>;
  create(professorId: string, input: CreateAssignmentInput): Promise<AdminAssignmentDetail>;
  update(
    professorId: string,
    assignmentId: string,
    input: UpdateAssignmentInput,
  ): Promise<AdminAssignmentDetail>;
  remove(
    professorId: string,
    assignmentId: string,
  ): Promise<{ deletedId: string; deletedAcknowledgements: number }>;
}

export function createAssignmentService(deps: { pool: Pool }): AssignmentService {
  const { pool } = deps;

  return {
    listForStudent(studentId, courseId) {
      return listAssignmentsForStudent(pool, studentId, courseId ?? null);
    },

    async detailForStudent(studentId, assignmentId) {
      const detail = await findAssignmentForStudent(pool, studentId, assignmentId);
      if (!detail) {
        // Not enrolled and not existing are deliberately indistinguishable.
        throw AppError.notFound('ASSIGNMENT_NOT_FOUND', ASSIGNMENT_NOT_FOUND);
      }
      return detail;
    },

    listForProfessor(professorId, courseId) {
      return listAssignmentsForAdmin(pool, professorId, courseId ?? null);
    },

    async detailForProfessor(professorId, assignmentId) {
      const detail = await buildAdminAssignmentDetail(pool, assignmentId, professorId);
      if (!detail) {
        throw AppError.notFound('ASSIGNMENT_NOT_FOUND', ASSIGNMENT_NOT_FOUND);
      }
      return detail;
    },

    async create(professorId, input) {
      return withTransaction(pool, async (client) => {
        await assertCourseOwned(client, professorId, input.courseId);
        await assertDueDateInFuture(client, input.dueDate);
        const row = await insertAssignment(client, {
          courseId: input.courseId,
          title: input.title,
          description: input.description,
          dueDate: input.dueDate,
          onedriveLink: input.onedriveLink,
          submissionType: input.submissionType,
          createdBy: professorId,
        });
        return (await buildAdminAssignmentDetail(client, row.id, professorId))!;
      });
    },

    async update(professorId, assignmentId, input) {
      return withTransaction(pool, async (client) => {
        const existing = await lockAssignmentRow(client, assignmentId);
        if (!existing || !(await professorTeachesCourse(client, professorId, existing.course_id))) {
          throw AppError.notFound('ASSIGNMENT_NOT_FOUND', ASSIGNMENT_NOT_FOUND);
        }
        if (input.courseId && input.courseId !== existing.course_id) {
          await assertCourseOwned(client, professorId, input.courseId);
          if (await assignmentHasAcknowledgements(client, assignmentId)) {
            throw AppError.conflict(
              'COURSE_LOCKED',
              'This assignment already has acknowledgements, so its course cannot be changed.',
              {
                courseId:
                  'This assignment already has acknowledgements, so its course cannot be changed.',
              },
            );
          }
        }
        if (
          input.submissionType &&
          input.submissionType !== existing.submission_type &&
          (await assignmentHasAcknowledgements(client, assignmentId))
        ) {
          throw AppError.conflict(
            'SUBMISSION_TYPE_LOCKED',
            'This assignment already has acknowledgements, so its submission type cannot be changed.',
            {
              submissionType:
                'This assignment already has acknowledgements, so its submission type cannot be changed.',
            },
          );
        }
        if (input.dueDate && input.dueDate.getTime() !== existing.due_date.getTime()) {
          // An unchanged due date is accepted even if it is already in the past,
          // so editing the description of a closed assignment still works.
          await assertDueDateInFuture(client, input.dueDate);
        }
        await updateAssignmentFields(client, assignmentId, {
          courseId: input.courseId,
          title: input.title,
          description: input.description,
          dueDate: input.dueDate,
          onedriveLink: input.onedriveLink,
          submissionType: input.submissionType,
        });
        return (await buildAdminAssignmentDetail(client, assignmentId, professorId))!;
      });
    },

    async remove(professorId, assignmentId) {
      return withTransaction(pool, async (client) => {
        const existing = await lockAssignmentRow(client, assignmentId);
        if (!existing || !(await professorTeachesCourse(client, professorId, existing.course_id))) {
          throw AppError.notFound('ASSIGNMENT_NOT_FOUND', ASSIGNMENT_NOT_FOUND);
        }
        const deletedAcknowledgements = await countAcknowledgementsForAssignment(
          client,
          assignmentId,
        );
        await deleteAssignmentRow(client, assignmentId);
        return { deletedId: assignmentId, deletedAcknowledgements };
      });
    },
  };
}
