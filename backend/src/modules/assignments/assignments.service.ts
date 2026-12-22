import type { Pool } from 'pg';
import { withTransaction, type Queryable } from '../../db/query.js';
import { AppError } from '../../lib/errors.js';
import { isForeignKeyViolation } from '../../lib/pgErrors.js';
import {
  buildAdminAssignmentDetail,
  countConfirmationsForAssignment,
  deleteAssignmentRow,
  findAssignmentForStudent,
  findExistingGroupIds,
  hasMinimumLeadTime,
  insertAssignment,
  listAssignmentsForAdmin,
  listAssignmentsForStudent,
  listGroupsWithConfirmations,
  listTargetGroupIds,
  lockAssignmentRow,
  replaceAssignmentTargets,
  setAssignmentTargetType,
  updateAssignmentFields,
  type AdminAssignmentDetail,
  type AdminAssignmentListItem,
  type AssignmentRow,
  type StudentAssignmentDetail,
} from './assignments.repository.js';
import type {
  AssignmentTarget,
  CreateAssignmentInput,
  UpdateAssignmentInput,
} from './assignments.schemas.js';

const ASSIGNMENT_NOT_FOUND = 'This assignment is no longer available.';
const GROUP_SELECTION_ERROR = 'Choose groups that still exist, then try again.';

async function assertDueDateInFuture(db: Queryable, dueDate: Date): Promise<void> {
  const allowed = await hasMinimumLeadTime(db, dueDate);
  if (!allowed) {
    throw AppError.validation({ dueDate: 'Choose a due date at least a minute from now.' });
  }
}

async function assertGroupsExist(db: Queryable, groupIds: string[]): Promise<void> {
  const existing = await findExistingGroupIds(db, groupIds);
  if (existing.length !== groupIds.length) {
    throw AppError.validation({ 'target.groupIds': GROUP_SELECTION_ERROR });
  }
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * Applies an aud/ target change without ever discarding confirmations silently:
 * - a targeted group whose current members already confirmed cannot be removed;
 * - switching from "all" to specific groups must keep every group that has confirmations.
 * Rejected requests change nothing because the caller's transaction rolls back.
 */
async function applyTargetChange(
  client: Queryable,
  existing: AssignmentRow,
  target: AssignmentTarget,
): Promise<void> {
  const newGroupIds = target.type === 'groups' ? target.groupIds : [];
  if (target.type === 'groups') {
    await assertGroupsExist(client, newGroupIds);
  }
  const newGroupSet = new Set(newGroupIds);
  const confirmedGroups = await listGroupsWithConfirmations(
    client,
    existing.id,
    existing.target_type,
  );

  if (existing.target_type === 'groups' && target.type === 'groups') {
    const currentGroupIds = await listTargetGroupIds(client, existing.id);
    const removed = new Set(currentGroupIds.filter((groupId) => !newGroupSet.has(groupId)));
    const locked = confirmedGroups.filter((group) => removed.has(group.groupId));
    if (locked.length > 0) {
      const message =
        locked.length === 1
          ? `${locked[0]!.name} already has confirmed submissions, so it cannot be removed from this assignment.`
          : `${joinNames(locked.map((group) => group.name))} already have confirmed submissions, so they cannot be removed from this assignment.`;
      throw AppError.conflict(
        'TARGET_GROUP_LOCKED',
        message,
        { target: message },
        { groups: locked },
      );
    }
  } else if (existing.target_type === 'all' && target.type === 'groups') {
    const missing = confirmedGroups.filter((group) => !newGroupSet.has(group.groupId));
    if (missing.length > 0) {
      const message = `Students in ${joinNames(missing.map((group) => group.name))} already confirmed. Keep those groups on the assignment, or keep it open to all students.`;
      throw AppError.conflict(
        'CONFIRMED_GROUPS_REQUIRED',
        message,
        { target: message },
        { groupIds: missing.map((group) => group.groupId), groups: missing },
      );
    }
  }

  await replaceAssignmentTargets(client, existing.id, target.type, newGroupIds);
  if (existing.target_type !== target.type) {
    await setAssignmentTargetType(client, existing.id, target.type);
  }
}

export interface AssignmentService {
  listForStudent(studentId: string): ReturnType<typeof listAssignmentsForStudent>;
  detailForStudent(studentId: string, assignmentId: string): Promise<StudentAssignmentDetail>;
  listForAdmin(): Promise<AdminAssignmentListItem[]>;
  detailForAdmin(assignmentId: string): Promise<AdminAssignmentDetail>;
  create(adminId: string, input: CreateAssignmentInput): Promise<AdminAssignmentDetail>;
  update(assignmentId: string, input: UpdateAssignmentInput): Promise<AdminAssignmentDetail>;
  remove(assignmentId: string): Promise<{ deletedId: string; deletedConfirmations: number }>;
}

export function createAssignmentService(deps: { pool: Pool }): AssignmentService {
  const { pool } = deps;

  return {
    listForStudent(studentId) {
      return listAssignmentsForStudent(pool, studentId);
    },

    async detailForStudent(studentId, assignmentId) {
      const detail = await findAssignmentForStudent(pool, studentId, assignmentId);
      if (!detail) {
        // Not eligible and not existing are deliberately indistinguishable.
        throw AppError.notFound('ASSIGNMENT_NOT_FOUND', ASSIGNMENT_NOT_FOUND);
      }
      return detail;
    },

    listForAdmin() {
      return listAssignmentsForAdmin(pool);
    },

    async detailForAdmin(assignmentId) {
      const detail = await buildAdminAssignmentDetail(pool, assignmentId);
      if (!detail) {
        throw AppError.notFound('ASSIGNMENT_NOT_FOUND', ASSIGNMENT_NOT_FOUND);
      }
      return detail;
    },

    async create(adminId, input) {
      try {
        return await withTransaction(pool, async (client) => {
          await assertDueDateInFuture(client, input.dueDate);
          if (input.target.type === 'groups') {
            await assertGroupsExist(client, input.target.groupIds);
          }
          const row = await insertAssignment(client, {
            title: input.title,
            description: input.description,
            dueDate: input.dueDate,
            onedriveLink: input.onedriveLink,
            targetType: input.target.type,
            createdBy: adminId,
          });
          await replaceAssignmentTargets(
            client,
            row.id,
            input.target.type,
            input.target.type === 'groups' ? input.target.groupIds : [],
          );
          return (await buildAdminAssignmentDetail(client, row.id))!;
        });
      } catch (error) {
        // A targeted group was deleted between validation and insert.
        if (isForeignKeyViolation(error)) {
          throw AppError.validation({ 'target.groupIds': GROUP_SELECTION_ERROR });
        }
        throw error;
      }
    },

    async update(assignmentId, input) {
      try {
        return await withTransaction(pool, async (client) => {
          const existing = await lockAssignmentRow(client, assignmentId);
          if (!existing) {
            throw AppError.notFound('ASSIGNMENT_NOT_FOUND', ASSIGNMENT_NOT_FOUND);
          }
          if (input.dueDate && input.dueDate.getTime() !== existing.due_date.getTime()) {
            // An unchanged due date is accepted even if it is already in the past,
            // so editing the description of a closed assignment still works.
            await assertDueDateInFuture(client, input.dueDate);
          }
          if (input.target) {
            await applyTargetChange(client, existing, input.target);
          }
          await updateAssignmentFields(client, assignmentId, {
            title: input.title,
            description: input.description,
            dueDate: input.dueDate,
            onedriveLink: input.onedriveLink,
          });
          return (await buildAdminAssignmentDetail(client, assignmentId))!;
        });
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          throw AppError.validation({ 'target.groupIds': GROUP_SELECTION_ERROR });
        }
        throw error;
      }
    },

    async remove(assignmentId) {
      return withTransaction(pool, async (client) => {
        const existing = await lockAssignmentRow(client, assignmentId);
        if (!existing) {
          throw AppError.notFound('ASSIGNMENT_NOT_FOUND', ASSIGNMENT_NOT_FOUND);
        }
        const deletedConfirmations = await countConfirmationsForAssignment(client, assignmentId);
        await deleteAssignmentRow(client, assignmentId);
        return { deletedId: assignmentId, deletedConfirmations };
      });
    },
  };
}
