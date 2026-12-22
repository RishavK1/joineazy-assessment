import type { Pool } from 'pg';
import { withTransaction } from '../../db/query.js';
import { AppError } from '../../lib/errors.js';
import type { Timeliness } from '../../lib/progress.js';
import {
  findSubmission,
  insertSubmission,
  lockEligibleAssignment,
} from './submissions.repository.js';

export interface ConfirmSubmissionResult {
  submission: {
    assignmentId: string;
    confirmedAt: string;
    timeliness: Timeliness;
  };
}

export interface SubmissionService {
  confirm(studentId: string, assignmentId: string): Promise<ConfirmSubmissionResult>;
}

export function createSubmissionService(deps: { pool: Pool }): SubmissionService {
  const { pool } = deps;

  return {
    async confirm(studentId, assignmentId) {
      return withTransaction(pool, async (client) => {
        const assignment = await lockEligibleAssignment(client, studentId, assignmentId);
        if (!assignment) {
          // Missing and not-eligible are the same 404, so targeted assignments stay private.
          throw AppError.notFound('ASSIGNMENT_NOT_FOUND', 'This assignment is not available.');
        }

        const confirmedAt = await insertSubmission(client, assignmentId, studentId);
        if (!confirmedAt) {
          const existing = await findSubmission(client, assignmentId, studentId);
          throw AppError.conflict(
            'ALREADY_CONFIRMED',
            'You have already confirmed this submission.',
            undefined,
            { confirmedAt: existing ? existing.toISOString() : null },
          );
        }

        // Late is derived, never stored: the confirmation instant is compared with the
        // current due date, so moving a due date reclassifies history honestly.
        const timeliness: Timeliness =
          confirmedAt.getTime() > assignment.dueDate.getTime() ? 'late' : 'on_time';

        return {
          submission: {
            assignmentId,
            confirmedAt: confirmedAt.toISOString(),
            timeliness,
          },
        };
      });
    },
  };
}
