/**
 * Single definitions of eligibility and acknowledgement.
 *
 * - A student is eligible for an assignment when enrolled in its course.
 * - An individual assignment is acknowledged by a row in submissions.
 * - A group assignment is acknowledged for every current group member by one
 *   row in group_acknowledgements, written by the group leader.
 *
 * Analytics and student-facing queries start from these CTEs so the rules live
 * in one place.
 */
export const ELIGIBLE_PAIRS_CTE = `
eligible_pairs AS (
  SELECT a.id AS assignment_id, ce.student_id, a.course_id
  FROM assignments a
  JOIN course_enrollments ce ON ce.course_id = a.course_id
)
`;

export const ACKNOWLEDGED_PAIRS_CTE = `
acknowledged_pairs AS (
  SELECT s.assignment_id, s.student_id, s.confirmed_at,
         'individual'::text AS source, NULL::uuid AS group_id, s.student_id AS acknowledged_by
  FROM submissions s
  JOIN assignments a ON a.id = s.assignment_id AND a.submission_type = 'individual'
  UNION ALL
  SELECT ga.assignment_id, gm.student_id, ga.acknowledged_at AS confirmed_at,
         'group'::text AS source, ga.group_id, ga.acknowledged_by
  FROM group_acknowledgements ga
  JOIN assignments a ON a.id = ga.assignment_id AND a.submission_type = 'group'
  JOIN group_members gm ON gm.group_id = ga.group_id AND gm.course_id = a.course_id
)
`;

export const ACKNOWLEDGEMENT_CTES = `${ELIGIBLE_PAIRS_CTE}, ${ACKNOWLEDGED_PAIRS_CTE}`;
