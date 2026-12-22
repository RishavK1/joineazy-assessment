/**
 * Single definition of "which student is expected to submit which assignment".
 *
 * - target_type = 'all': every user with role student, whether or not they are
 *   in a group (the brief says "assign to all students").
 * - target_type = 'groups': every current member of each targeted group.
 *
 * Analytics queries all start from this CTE, so the rule lives in one place.
 * Student-facing queries use the equivalent WHERE predicate (see assignments.repository).
 */
export const ELIGIBLE_PAIRS_CTE = `
eligible_pairs AS (
  SELECT a.id AS assignment_id, u.id AS student_id
  FROM assignments a
  JOIN users u ON u.role = 'student' AND a.target_type = 'all'
  UNION
  SELECT ag.assignment_id, gm.student_id
  FROM assignment_groups ag
  JOIN group_members gm ON gm.group_id = ag.group_id
)
`;
