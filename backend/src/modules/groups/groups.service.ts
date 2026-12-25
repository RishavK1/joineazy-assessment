import type { Pool } from 'pg';
import { withTransaction, type Queryable } from '../../db/query.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation } from '../../lib/pgErrors.js';
import { studentIsEnrolled } from '../courses/courses.repository.js';
import {
  buildGroupDto,
  deleteGroupRow,
  deleteMember,
  findMembership,
  findNextLeaderId,
  findStudentByIdentifier,
  insertGroup,
  insertMember,
  listGroupsForStudent,
  lockGroupRow,
  lockStudentRow,
  transferLeadership,
  updateGroupName,
  type AddedMemberDto,
  type GroupDto,
  type GroupRow,
} from './groups.repository.js';

export interface LeaveResult {
  left: true;
  groupDeleted: boolean;
  newLeaderId: string | null;
}

export interface GroupService {
  listMine(studentId: string, courseId?: string): Promise<GroupDto[]>;
  create(studentId: string, input: { courseId: string; name: string }): Promise<GroupDto>;
  rename(studentId: string, groupId: string, input: { name: string }): Promise<GroupDto>;
  remove(studentId: string, groupId: string): Promise<{ deletedGroupId: string }>;
  addMember(
    studentId: string,
    groupId: string,
    input: { identifier: string },
  ): Promise<AddedMemberDto>;
  removeMember(
    studentId: string,
    groupId: string,
    memberId: string,
  ): Promise<{ removedStudentId: string }>;
  leave(studentId: string, groupId: string): Promise<LeaveResult>;
}

const GROUP_NOT_FOUND = 'This group is no longer available.';
const NOT_GROUP_LEADER = 'Only the group leader can do this.';

function groupNameTaken(): AppError {
  const message = 'A group with this name already exists in this course. Try another name.';
  return AppError.conflict('GROUP_NAME_TAKEN', message, { name: message });
}

function alreadyInGroup(): AppError {
  return AppError.conflict(
    'ALREADY_IN_GROUP',
    'You are already in a group for this course. Leave or delete your current group first.',
  );
}

/**
 * Loads a group the requester leads. Non-members get the same 404 as a missing
 * group so private group ids cannot be probed; plain members get 403.
 */
async function requireLedGroup(
  db: Queryable,
  requesterId: string,
  groupId: string,
): Promise<GroupRow> {
  const group = await lockGroupRow(db, groupId);
  const membership = group ? await findMembership(db, requesterId, group.course_id) : null;
  if (!group || membership?.groupId !== groupId) {
    throw AppError.notFound('GROUP_NOT_FOUND', GROUP_NOT_FOUND);
  }
  if (group.leader_id !== requesterId) {
    throw new AppError(403, 'NOT_GROUP_LEADER', NOT_GROUP_LEADER);
  }
  return group;
}

export function createGroupService(deps: { pool: Pool }): GroupService {
  const { pool } = deps;

  return {
    async listMine(studentId, courseId) {
      const groups = await listGroupsForStudent(pool, studentId, courseId ?? null);
      return Promise.all(groups.map((group) => buildGroupDto(pool, group)));
    },

    async create(studentId, input) {
      try {
        return await withTransaction(pool, async (client) => {
          if (!(await studentIsEnrolled(client, studentId, input.courseId))) {
            throw AppError.notFound('COURSE_NOT_FOUND', 'This course is not available.');
          }
          await lockStudentRow(client, studentId);
          const existing = await findMembership(client, studentId, input.courseId);
          if (existing) throw alreadyInGroup();

          const group = await insertGroup(client, {
            courseId: input.courseId,
            name: input.name,
            leaderId: studentId,
          });
          await insertMember(client, group.id, group.course_id, studentId);
          return buildGroupDto(client, group);
        });
      } catch (error) {
        if (isUniqueViolation(error, 'groups_course_name_lower_key')) throw groupNameTaken();
        if (isUniqueViolation(error, 'group_members_one_group_per_course')) throw alreadyInGroup();
        throw error;
      }
    },

    async rename(studentId, groupId, input) {
      return withTransaction(pool, async (client) => {
        const group = await requireLedGroup(client, studentId, groupId);
        if (group.name === input.name) {
          return buildGroupDto(client, group);
        }
        try {
          const updated = await updateGroupName(client, groupId, input.name);
          if (!updated) throw AppError.notFound('GROUP_NOT_FOUND', GROUP_NOT_FOUND);
          return await buildGroupDto(client, updated);
        } catch (error) {
          if (isUniqueViolation(error, 'groups_course_name_lower_key')) throw groupNameTaken();
          throw error;
        }
      });
    },

    async remove(studentId, groupId) {
      return withTransaction(pool, async (client) => {
        await requireLedGroup(client, studentId, groupId);
        await deleteGroupRow(client, groupId);
        return { deletedGroupId: groupId };
      });
    },

    async addMember(studentId, groupId, input) {
      let targetId: string | null = null;
      try {
        return await withTransaction(pool, async (client) => {
          const group = await requireLedGroup(client, studentId, groupId);
          const target = await findStudentByIdentifier(client, input.identifier);
          if (!target) {
            throw AppError.notFound(
              'STUDENT_NOT_FOUND',
              'No student matches that email address or student ID.',
            );
          }
          targetId = target.id;
          if (target.id === studentId) {
            throw AppError.conflict(
              'SELF_ADD',
              'You are already in this group, so you cannot add yourself.',
            );
          }
          if (!(await studentIsEnrolled(client, target.id, group.course_id))) {
            throw AppError.conflict('NOT_ENROLLED', 'That student is not enrolled in this course.');
          }

          const existing = await findMembership(client, target.id, group.course_id);
          if (existing) {
            throw existing.groupId === groupId
              ? AppError.conflict('ALREADY_IN_GROUP', 'This student is already in your group.')
              : AppError.conflict(
                  'STUDENT_IN_ANOTHER_GROUP',
                  'This student is already in another group for this course.',
                );
          }

          const joinedAt = await insertMember(client, group.id, group.course_id, target.id);
          return {
            id: target.id,
            fullName: target.full_name,
            email: target.email,
            studentCode: target.student_code,
            joinedAt: joinedAt.toISOString(),
          };
        });
      } catch (error) {
        if (isUniqueViolation(error, 'group_members_one_group_per_course') && targetId) {
          throw AppError.conflict(
            'STUDENT_IN_ANOTHER_GROUP',
            'This student is already in another group for this course.',
          );
        }
        throw error;
      }
    },

    async removeMember(studentId, groupId, memberId) {
      return withTransaction(pool, async (client) => {
        await requireLedGroup(client, studentId, groupId);
        if (memberId === studentId) {
          throw new AppError(
            422,
            'REMOVE_SELF',
            'Use Leave group to leave your own group so leadership can be handed over.',
          );
        }
        const removed = await deleteMember(client, groupId, memberId);
        if (!removed) {
          throw AppError.notFound('MEMBER_NOT_FOUND', 'That student is not in this group.');
        }
        return { removedStudentId: memberId };
      });
    },

    async leave(studentId, groupId) {
      return withTransaction(pool, async (client) => {
        const group = await lockGroupRow(client, groupId);
        const membership = group ? await findMembership(client, studentId, group.course_id) : null;
        if (!group || membership?.groupId !== groupId) {
          throw AppError.notFound('NOT_IN_GROUP', 'You are not in this group.');
        }

        if (group.leader_id !== studentId) {
          await deleteMember(client, groupId, studentId);
          return { left: true, groupDeleted: false, newLeaderId: group.leader_id };
        }

        const nextLeaderId = await findNextLeaderId(client, groupId, studentId);
        if (!nextLeaderId) {
          await deleteGroupRow(client, groupId);
          return { left: true, groupDeleted: true, newLeaderId: null };
        }

        await transferLeadership(client, groupId, nextLeaderId);
        await deleteMember(client, groupId, studentId);
        return { left: true, groupDeleted: false, newLeaderId: nextLeaderId };
      });
    },
  };
}
