import type { Pool } from 'pg';
import { withTransaction, type Queryable } from '../../db/query.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation } from '../../lib/pgErrors.js';
import {
  buildGroupDto,
  countGroupConsequences,
  deleteGroupRow,
  deleteMember,
  findGroupForStudent,
  findMembership,
  findNextOwnerId,
  findStudentByIdentifier,
  insertGroup,
  insertMember,
  lockGroupRow,
  lockStudentRow,
  transferOwnership,
  updateGroupName,
  type AddedMemberDto,
  type GroupDto,
  type GroupRow,
} from './groups.repository.js';

export interface LeaveResult {
  left: true;
  groupDeleted: boolean;
  newOwnerId: string | null;
  releasedAssignmentCount: number;
  releasedConfirmationCount: number;
}

export interface DeleteGroupResult {
  deletedGroupId: string;
  releasedAssignmentCount: number;
  releasedConfirmationCount: number;
}

export interface GroupService {
  getMine(studentId: string): Promise<GroupDto | null>;
  create(studentId: string, input: { name: string }): Promise<GroupDto>;
  rename(studentId: string, groupId: string, input: { name: string }): Promise<GroupDto>;
  remove(studentId: string, groupId: string): Promise<DeleteGroupResult>;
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
const NOT_GROUP_OWNER = 'Only the group owner can do this.';

function groupNameTaken(): AppError {
  const message = 'A group with this name already exists. Try another name.';
  return AppError.conflict('GROUP_NAME_TAKEN', message, { name: message });
}

function alreadyInGroup(): AppError {
  return AppError.conflict(
    'ALREADY_IN_GROUP',
    'You are already in a group. Leave or delete your current group first.',
  );
}

/**
 * Loads a group the requester owns. Non-members get the same 404 as a missing
 * group so private group ids cannot be probed; plain members get 403.
 */
async function requireOwnedGroup(
  db: Queryable,
  requesterId: string,
  groupId: string,
): Promise<GroupRow> {
  const group = await lockGroupRow(db, groupId);
  const membership = await findMembership(db, requesterId);
  const inThisGroup = membership?.groupId === groupId;
  if (!group || !inThisGroup) {
    throw AppError.notFound('GROUP_NOT_FOUND', GROUP_NOT_FOUND);
  }
  if (group.owner_id !== requesterId) {
    throw new AppError(403, 'NOT_GROUP_OWNER', NOT_GROUP_OWNER);
  }
  return group;
}

export function createGroupService(deps: { pool: Pool }): GroupService {
  const { pool } = deps;

  return {
    async getMine(studentId) {
      const group = await findGroupForStudent(pool, studentId);
      return group ? buildGroupDto(pool, group) : null;
    },

    async create(studentId, input) {
      try {
        return await withTransaction(pool, async (client) => {
          await lockStudentRow(client, studentId);
          const existing = await findMembership(client, studentId);
          if (existing) throw alreadyInGroup();

          const group = await insertGroup(client, { name: input.name, ownerId: studentId });
          await insertMember(client, group.id, studentId);
          return buildGroupDto(client, group);
        });
      } catch (error) {
        if (isUniqueViolation(error, 'groups_name_lower_key')) throw groupNameTaken();
        if (isUniqueViolation(error, 'group_members_one_group_per_student')) throw alreadyInGroup();
        throw error;
      }
    },

    async rename(studentId, groupId, input) {
      return withTransaction(pool, async (client) => {
        const group = await requireOwnedGroup(client, studentId, groupId);
        if (group.name === input.name) {
          return buildGroupDto(client, group);
        }
        try {
          const updated = await updateGroupName(client, groupId, input.name);
          if (!updated) throw AppError.notFound('GROUP_NOT_FOUND', GROUP_NOT_FOUND);
          return await buildGroupDto(client, updated);
        } catch (error) {
          if (isUniqueViolation(error, 'groups_name_lower_key')) throw groupNameTaken();
          throw error;
        }
      });
    },

    async remove(studentId, groupId) {
      return withTransaction(pool, async (client) => {
        await requireOwnedGroup(client, studentId, groupId);
        const consequences = await countGroupConsequences(client, groupId);
        await deleteGroupRow(client, groupId);
        return {
          deletedGroupId: groupId,
          releasedAssignmentCount: consequences.targetedAssignmentCount,
          releasedConfirmationCount: consequences.confirmedOnTargetedCount,
        };
      });
    },

    async addMember(studentId, groupId, input) {
      let targetId: string | null = null;
      try {
        return await withTransaction(pool, async (client) => {
          const group = await requireOwnedGroup(client, studentId, groupId);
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

          const existing = await findMembership(client, target.id);
          if (existing) {
            throw existing.groupId === groupId
              ? AppError.conflict('ALREADY_IN_GROUP', 'This student is already in your group.')
              : AppError.conflict(
                  'STUDENT_IN_ANOTHER_GROUP',
                  'This student is already in another group.',
                );
          }

          const joinedAt = await insertMember(client, group.id, target.id);
          return {
            id: target.id,
            fullName: target.full_name,
            email: target.email,
            studentCode: target.student_code,
            joinedAt: joinedAt.toISOString(),
          };
        });
      } catch (error) {
        // Another group added the same student between our membership check and insert.
        if (isUniqueViolation(error, 'group_members_one_group_per_student') && targetId) {
          const membership = await findMembership(pool, targetId);
          if (membership?.groupId === groupId) {
            throw AppError.conflict('ALREADY_IN_GROUP', 'This student is already in your group.');
          }
          throw AppError.conflict(
            'STUDENT_IN_ANOTHER_GROUP',
            'This student is already in another group.',
          );
        }
        throw error;
      }
    },

    async removeMember(studentId, groupId, memberId) {
      return withTransaction(pool, async (client) => {
        await requireOwnedGroup(client, studentId, groupId);
        if (memberId === studentId) {
          throw new AppError(
            422,
            'REMOVE_SELF',
            'Use Leave group to leave your own group so ownership can be handed over.',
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
        const membership = await findMembership(client, studentId);
        if (!group || membership?.groupId !== groupId) {
          throw AppError.notFound('NOT_IN_GROUP', 'You are not in this group.');
        }

        if (group.owner_id !== studentId) {
          await deleteMember(client, groupId, studentId);
          return {
            left: true,
            groupDeleted: false,
            newOwnerId: group.owner_id,
            releasedAssignmentCount: 0,
            releasedConfirmationCount: 0,
          };
        }

        const nextOwnerId = await findNextOwnerId(client, groupId, studentId);
        if (!nextOwnerId) {
          const consequences = await countGroupConsequences(client, groupId);
          await deleteGroupRow(client, groupId);
          return {
            left: true,
            groupDeleted: true,
            newOwnerId: null,
            releasedAssignmentCount: consequences.targetedAssignmentCount,
            releasedConfirmationCount: consequences.confirmedOnTargetedCount,
          };
        }

        await transferOwnership(client, groupId, nextOwnerId);
        await deleteMember(client, groupId, studentId);
        return {
          left: true,
          groupDeleted: false,
          newOwnerId: nextOwnerId,
          releasedAssignmentCount: 0,
          releasedConfirmationCount: 0,
        };
      });
    },
  };
}
