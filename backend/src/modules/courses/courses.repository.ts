import { ACKNOWLEDGEMENT_CTES } from '../../db/eligibility.js';
import type { Queryable } from '../../db/query.js';
import { completionPct } from '../../lib/progress.js';

export interface StudentCourseSummary {
  id: string;
  code: string;
  title: string;
  description: string;
  professorId: string;
  professorName: string;
  assignmentCount: number;
  acknowledgedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
  group: { id: string; name: string; isLeader: boolean } | null;
}

export interface ProfessorCourseSummary {
  id: string;
  code: string;
  title: string;
  description: string;
  professorId: string;
  professorName: string;
  assignmentCount: number;
  activeAssignmentCount: number;
  studentCount: number;
  groupCount: number;
  acknowledgedCount: number;
  expectedCount: number;
  pendingCount: number;
  overduePendingCount: number;
  completionPct: number;
}

export async function listCoursesForStudent(
  db: Queryable,
  studentId: string,
): Promise<StudentCourseSummary[]> {
  const result = await db.query<{
    id: string;
    code: string;
    title: string;
    description: string;
    professor_id: string;
    professor_name: string;
    group_id: string | null;
    group_name: string | null;
    is_leader: boolean | null;
    assignment_count: number;
    acknowledged_count: number;
    pending_count: number;
    overdue_pending_count: number;
  }>(
    `WITH ${ACKNOWLEDGEMENT_CTES}
     SELECT c.id, c.code, c.title, c.description,
            c.professor_id, p.full_name AS professor_name,
            g.id AS group_id, g.name AS group_name,
            (g.leader_id = $1) AS is_leader,
            count(a.id)::int AS assignment_count,
            count(a.id) FILTER (WHERE ap.assignment_id IS NOT NULL)::int AS acknowledged_count,
            count(a.id) FILTER (WHERE ap.assignment_id IS NULL)::int AS pending_count,
            count(a.id) FILTER (
              WHERE ap.assignment_id IS NULL AND a.due_date <= now()
            )::int AS overdue_pending_count
     FROM courses c
     JOIN users p ON p.id = c.professor_id
     JOIN course_enrollments ce ON ce.course_id = c.id AND ce.student_id = $1
     LEFT JOIN group_members gm ON gm.course_id = c.id AND gm.student_id = $1
     LEFT JOIN groups g ON g.id = gm.group_id
     LEFT JOIN assignments a ON a.course_id = c.id
     LEFT JOIN acknowledged_pairs ap ON ap.assignment_id = a.id AND ap.student_id = $1
     GROUP BY c.id, p.full_name, g.id
     ORDER BY c.code ASC, c.id ASC`,
    [studentId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    professorId: row.professor_id,
    professorName: row.professor_name,
    assignmentCount: row.assignment_count,
    acknowledgedCount: row.acknowledged_count,
    pendingCount: row.pending_count,
    overduePendingCount: row.overdue_pending_count,
    completionPct: completionPct(row.acknowledged_count, row.assignment_count),
    group:
      row.group_id && row.group_name
        ? { id: row.group_id, name: row.group_name, isLeader: row.is_leader === true }
        : null,
  }));
}

export async function findCourseForStudent(
  db: Queryable,
  studentId: string,
  courseId: string,
): Promise<StudentCourseSummary | null> {
  const courses = await listCoursesForStudent(db, studentId);
  return courses.find((course) => course.id === courseId) ?? null;
}

export async function listCoursesForProfessor(
  db: Queryable,
  professorId: string,
): Promise<ProfessorCourseSummary[]> {
  const result = await db.query<{
    id: string;
    code: string;
    title: string;
    description: string;
    professor_id: string;
    professor_name: string;
    assignment_count: number;
    active_assignment_count: number;
    student_count: number;
    group_count: number;
    acknowledged_count: number;
    expected_count: number;
    pending_count: number;
    overdue_pending_count: number;
  }>(
    `WITH ${ACKNOWLEDGEMENT_CTES}
     SELECT c.id, c.code, c.title, c.description,
            c.professor_id, p.full_name AS professor_name,
            (SELECT count(*)::int FROM assignments a WHERE a.course_id = c.id)
              AS assignment_count,
            (SELECT count(*)::int FROM assignments a
              WHERE a.course_id = c.id AND a.due_date > now()) AS active_assignment_count,
            (SELECT count(*)::int FROM course_enrollments ce WHERE ce.course_id = c.id)
              AS student_count,
            (SELECT count(*)::int FROM groups g WHERE g.course_id = c.id) AS group_count,
            (SELECT count(*)::int
               FROM assignments a
               JOIN acknowledged_pairs ap ON ap.assignment_id = a.id
              WHERE a.course_id = c.id) AS acknowledged_count,
            (SELECT count(*)::int
               FROM assignments a
               JOIN eligible_pairs e ON e.assignment_id = a.id
              WHERE a.course_id = c.id) AS expected_count,
            (SELECT count(*)::int
               FROM assignments a
               JOIN eligible_pairs e ON e.assignment_id = a.id
               LEFT JOIN acknowledged_pairs ap
                 ON ap.assignment_id = a.id AND ap.student_id = e.student_id
              WHERE a.course_id = c.id AND ap.assignment_id IS NULL) AS pending_count,
            (SELECT count(*)::int
               FROM assignments a
               JOIN eligible_pairs e ON e.assignment_id = a.id
               LEFT JOIN acknowledged_pairs ap
                 ON ap.assignment_id = a.id AND ap.student_id = e.student_id
              WHERE a.course_id = c.id AND ap.assignment_id IS NULL
                AND a.due_date <= now()) AS overdue_pending_count
     FROM courses c
     JOIN users p ON p.id = c.professor_id
     WHERE c.professor_id = $1
     ORDER BY c.code ASC, c.id ASC`,
    [professorId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    professorId: row.professor_id,
    professorName: row.professor_name,
    assignmentCount: row.assignment_count,
    activeAssignmentCount: row.active_assignment_count,
    studentCount: row.student_count,
    groupCount: row.group_count,
    acknowledgedCount: row.acknowledged_count,
    expectedCount: row.expected_count,
    pendingCount: row.pending_count,
    overduePendingCount: row.overdue_pending_count,
    completionPct: completionPct(row.acknowledged_count, row.expected_count),
  }));
}

export async function findCourseForProfessor(
  db: Queryable,
  professorId: string,
  courseId: string,
): Promise<ProfessorCourseSummary | null> {
  const courses = await listCoursesForProfessor(db, professorId);
  return courses.find((course) => course.id === courseId) ?? null;
}

export async function professorTeachesCourse(
  db: Queryable,
  professorId: string,
  courseId: string,
): Promise<boolean> {
  const result = await db.query<{ ok: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM courses WHERE id = $1 AND professor_id = $2) AS ok',
    [courseId, professorId],
  );
  return result.rows[0]?.ok === true;
}

/** Enrollments for a set of courses; seed and tests rely on this shape. */
export async function studentIsEnrolled(
  db: Queryable,
  studentId: string,
  courseId: string,
): Promise<boolean> {
  const result = await db.query<{ ok: boolean }>(
    'SELECT EXISTS (SELECT 1 FROM course_enrollments WHERE course_id = $1 AND student_id = $2) AS ok',
    [courseId, studentId],
  );
  return result.rows[0]?.ok === true;
}
