import type { Queryable } from '../../db/query.js';

/**
 * Locks the assignment row in SHARE mode and returns its due date only when
 * the student is eligible. The lock makes a concurrent assignment delete wait,
 * so a confirmation can never be inserted for an assignment that is vanishing.
 */
export async function lockEligibleAssignment(
  db: Queryable,
  studentId: string,
  assignmentId: string,
): Promise<{ dueDate: Date } | null> {
  const result = await db.query<{ due_date: Date }>(
    `SELECT a.due_date
     FROM assignments a
     WHERE a.id = $2
       AND (
         a.target_type = 'all'
         OR EXISTS (
           SELECT 1 FROM assignment_groups ag
           JOIN group_members gm ON gm.group_id = ag.group_id
           WHERE ag.assignment_id = a.id AND gm.student_id = $1
         )
       )
     FOR SHARE OF a`,
    [studentId, assignmentId],
  );
  const row = result.rows[0];
  return row ? { dueDate: row.due_date } : null;
}

/** Returns the confirmation time, or null when this student already confirmed. */
export async function insertSubmission(
  db: Queryable,
  assignmentId: string,
  studentId: string,
): Promise<Date | null> {
  const result = await db.query<{ confirmed_at: Date }>(
    `INSERT INTO submissions (assignment_id, student_id)
     VALUES ($1, $2)
     ON CONFLICT (assignment_id, student_id) DO NOTHING
     RETURNING confirmed_at`,
    [assignmentId, studentId],
  );
  return result.rows[0]?.confirmed_at ?? null;
}

export async function findSubmission(
  db: Queryable,
  assignmentId: string,
  studentId: string,
): Promise<Date | null> {
  const result = await db.query<{ confirmed_at: Date }>(
    'SELECT confirmed_at FROM submissions WHERE assignment_id = $1 AND student_id = $2',
    [assignmentId, studentId],
  );
  return result.rows[0]?.confirmed_at ?? null;
}
