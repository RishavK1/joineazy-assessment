import type { Pool } from 'pg';
import { withTransaction } from '../../db/query.js';
import { AppError } from '../../lib/errors.js';
import type { Timeliness } from '../../lib/progress.js';
import type { SubmissionType } from '../assignments/assignments.schemas.js';

export interface ConfirmSubmissionResult {
  submission: {
    assignmentId: string;
    confirmedAt: string;
    timeliness: Timeliness;
    submissionType: SubmissionType;
    groupId: string | null;
    affectedStudentIds: string[];
  };
}

export interface SubmissionService {
  confirm(studentId: string, assignmentId: string): Promise<ConfirmSubmissionResult>;
}

interface EligibleAssignmentRow {
  course_id: string;
  submission_type: SubmissionType;
  due_date: Date;
}

interface GroupRow {
  id: string;
  name: string;
  leader_id: string;
}

export function createSubmissionService(deps: { pool: Pool }): SubmissionService {
  const { pool } = deps;

  return {
    async confirm(studentId, assignmentId) {
      return withTransaction(pool, async (client) => {
        const assignmentResult = await client.query<EligibleAssignmentRow>(
          `SELECT a.course_id, a.submission_type, a.due_date
           FROM assignments a
           JOIN course_enrollments ce ON ce.course_id = a.course_id AND ce.student_id = $1
           WHERE a.id = $2
           FOR SHARE OF a`,
          [studentId, assignmentId],
        );
        const assignment = assignmentResult.rows[0];
        if (!assignment) {
          // Missing and not-enrolled are the same 404, so other courses stay private.
          throw AppError.notFound('ASSIGNMENT_NOT_FOUND', 'This assignment is not available.');
        }

        let confirmedAt: Date | null;
        let groupId: string | null = null;
        let affectedStudentIds = [studentId];

        if (assignment.submission_type === 'individual') {
          const inserted = await client.query<{ confirmed_at: Date }>(
            `INSERT INTO submissions (assignment_id, student_id)
             VALUES ($1, $2)
             ON CONFLICT (assignment_id, student_id) DO NOTHING
             RETURNING confirmed_at`,
            [assignmentId, studentId],
          );
          confirmedAt = inserted.rows[0]?.confirmed_at ?? null;
          if (!confirmedAt) {
            const existing = await client.query<{ confirmed_at: Date }>(
              'SELECT confirmed_at FROM submissions WHERE assignment_id = $1 AND student_id = $2',
              [assignmentId, studentId],
            );
            throw AppError.conflict(
              'ALREADY_CONFIRMED',
              'You have already acknowledged this submission.',
              undefined,
              { confirmedAt: existing.rows[0]?.confirmed_at.toISOString() ?? null },
            );
          }
        } else {
          const groupResult = await client.query<GroupRow>(
            `SELECT g.id, g.name, g.leader_id
             FROM group_members gm
             JOIN groups g ON g.id = gm.group_id
             WHERE gm.course_id = $1 AND gm.student_id = $2
             FOR UPDATE OF g`,
            [assignment.course_id, studentId],
          );
          const group = groupResult.rows[0];
          if (!group) {
            throw AppError.conflict(
              'GROUP_REQUIRED',
              'Join or create a group in this course before acknowledging a group assignment.',
            );
          }
          if (group.leader_id !== studentId) {
            throw new AppError(
              403,
              'LEADER_ONLY',
              'Only the group leader can acknowledge this group assignment.',
            );
          }

          const inserted = await client.query<{ acknowledged_at: Date }>(
            `INSERT INTO group_acknowledgements
               (assignment_id, group_id, course_id, acknowledged_by)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (assignment_id, group_id) DO NOTHING
             RETURNING acknowledged_at`,
            [assignmentId, group.id, assignment.course_id, studentId],
          );
          confirmedAt = inserted.rows[0]?.acknowledged_at ?? null;
          if (!confirmedAt) {
            const existing = await client.query<{ acknowledged_at: Date }>(
              'SELECT acknowledged_at FROM group_acknowledgements WHERE assignment_id = $1 AND group_id = $2',
              [assignmentId, group.id],
            );
            throw AppError.conflict(
              'ALREADY_CONFIRMED',
              'Your group has already acknowledged this submission.',
              undefined,
              { confirmedAt: existing.rows[0]?.acknowledged_at.toISOString() ?? null },
            );
          }
          groupId = group.id;
          const members = await client.query<{ student_id: string }>(
            'SELECT student_id FROM group_members WHERE group_id = $1 ORDER BY joined_at ASC, student_id ASC',
            [group.id],
          );
          affectedStudentIds = members.rows.map((row) => row.student_id);
        }

        // Late is derived, never stored: the acknowledgement instant is compared
        // with the current due date, so moving a due date reclassifies history honestly.
        const timeliness: Timeliness =
          confirmedAt.getTime() > assignment.due_date.getTime() ? 'late' : 'on_time';

        return {
          submission: {
            assignmentId,
            confirmedAt: confirmedAt.toISOString(),
            timeliness,
            submissionType: assignment.submission_type,
            groupId,
            affectedStudentIds,
          },
        };
      });
    },
  };
}
