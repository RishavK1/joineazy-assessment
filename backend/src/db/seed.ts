import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import type { AppConfig } from '../config/env.js';
import { hashPassword } from '../lib/password.js';
import { withTransaction } from './query.js';

const HOUR = 60 * 60 * 1000;

export interface SeedSummary {
  professorEmail: string;
  professorCount: number;
  studentCount: number;
  courseCount: number;
  groupCount: number;
  assignmentCount: number;
  acknowledgementCount: number;
}

type SeedConfig = Pick<
  AppConfig,
  'seedAdminName' | 'seedAdminEmail' | 'seedAdminPassword' | 'seedDemoPassword' | 'bcryptRounds'
>;

const SECOND_PROFESSOR = {
  fullName: 'Dr. Arjun Verma',
  email: 'arjun.verma@college.test',
} as const;

const STUDENTS = [
  { key: 'aarav', fullName: 'Aarav Nair', studentCode: '2023UCS1001' },
  { key: 'bhavna', fullName: 'Bhavna Rao', studentCode: '2023UCS1002' },
  { key: 'chirag', fullName: 'Chirag Patel', studentCode: '2023UCS1003' },
  { key: 'diya', fullName: 'Diya Singh', studentCode: '2023UCS1004' },
  { key: 'eshan', fullName: 'Eshan Gupta', studentCode: '2023UCS1005' },
  { key: 'farah', fullName: 'Farah Khan', studentCode: '2023UCS1006' },
  { key: 'gaurav', fullName: 'Gaurav Mehta', studentCode: '2023UCS1007' },
  { key: 'harini', fullName: 'Harini Iyer', studentCode: '2023UCS1008' },
  { key: 'imran', fullName: 'Imran Sheikh', studentCode: '2023UCS1009' },
  { key: 'juhi', fullName: 'Juhi Deshmukh', studentCode: '2023UCS1010' },
  { key: 'kabir', fullName: 'Kabir Malhotra', studentCode: '2023UCS1011' },
  { key: 'lavanya', fullName: 'Lavanya Reddy', studentCode: '2023UCS1012' },
] as const;

type StudentKey = (typeof STUDENTS)[number]['key'];

function emailFor(fullName: string): string {
  return `${fullName.toLowerCase().replace(/\s+/g, '.')}@college.test`;
}

const REAL_ONEDRIVE_LINK =
  'https://1drv.ms/f/c/feafaa3ec7ae5ae9/IgA0FoQkCDNmRo8n7xInb6ZrAdEOf_c5wURKzkow9w76tkg?e=7BAQQ9';

interface SeedCourse {
  key: string;
  code: string;
  title: string;
  description: string;
  professor: 'primary' | 'second';
  students: StudentKey[];
}

const COURSES: SeedCourse[] = [
  {
    key: 'dbms',
    code: 'CS301',
    title: 'Database Systems',
    description:
      'Relational modelling, SQL, normalisation, transactions and query tuning for real application schemas.',
    professor: 'primary',
    students: [
      'aarav',
      'bhavna',
      'chirag',
      'diya',
      'eshan',
      'farah',
      'gaurav',
      'harini',
      'imran',
      'juhi',
      'kabir',
      'lavanya',
    ],
  },
  {
    key: 'web',
    code: 'CS302',
    title: 'Web Engineering',
    description:
      'Designing and building accessible, responsive full stack applications with modern frontend and API practices.',
    professor: 'primary',
    students: ['aarav', 'bhavna', 'chirag', 'diya', 'eshan', 'farah', 'gaurav', 'harini'],
  },
  {
    key: 'os',
    code: 'CS303',
    title: 'Operating Systems',
    description:
      'Processes, threads, scheduling, synchronisation, memory management and file systems with hands-on labs.',
    professor: 'second',
    students: ['aarav', 'bhavna', 'diya', 'juhi', 'kabir', 'lavanya'],
  },
];

type CourseKey = (typeof COURSES)[number]['key'];

interface SeedGroup {
  name: string;
  course: CourseKey;
  leader: StudentKey;
  /** Members in join order after the leader. */
  members: StudentKey[];
}

const GROUPS: SeedGroup[] = [
  { name: 'Atlas', course: 'dbms', leader: 'aarav', members: ['bhavna', 'chirag', 'diya'] },
  { name: 'Bravo', course: 'dbms', leader: 'eshan', members: ['farah', 'gaurav'] },
  { name: 'Atlas Web', course: 'web', leader: 'aarav', members: ['bhavna', 'chirag'] },
  { name: 'Pixel', course: 'web', leader: 'diya', members: ['eshan', 'farah'] },
  { name: 'Kernel', course: 'os', leader: 'juhi', members: ['kabir', 'lavanya'] },
];

interface SeedAssignment {
  key: string;
  course: CourseKey;
  title: string;
  description: string;
  createdHoursAgo: number;
  dueInHours: number;
  submissionType: 'individual' | 'group';
  /** Individual acknowledgements keyed by student. */
  confirmations?: Array<{ student: StudentKey; hoursAgo: number }>;
  /** Group acknowledgements keyed by group name; acknowledged by the group leader. */
  groupAcknowledgements?: Array<{ group: string; hoursAgo: number }>;
}

const ASSIGNMENTS: SeedAssignment[] = [
  {
    key: 'erDiagram',
    course: 'dbms',
    title: 'ER diagram and schema report',
    description:
      'Model the campus placement portal as an entity relationship diagram. List every table, primary key and foreign key, then explain two relationships in a short paragraph. Export the final PDF as ER_Diagram_Report.pdf and keep the editable source in the same folder.',
    createdHoursAgo: 12 * 24,
    dueInHours: -3 * 24,
    submissionType: 'individual',
    confirmations: [
      { student: 'aarav', hoursAgo: 5 * 24 },
      { student: 'bhavna', hoursAgo: 4 * 24 + 6 },
      { student: 'eshan', hoursAgo: 4 * 24 },
      { student: 'farah', hoursAgo: 3 * 24 + 12 },
      { student: 'harini', hoursAgo: 3 * 24 + 4 },
      { student: 'juhi', hoursAgo: 3 * 24 + 2 },
      { student: 'lavanya', hoursAgo: 76 },
      { student: 'chirag', hoursAgo: 2 * 24 + 2 },
      { student: 'gaurav', hoursAgo: 2 * 24 + 5 },
      { student: 'imran', hoursAgo: 50 },
    ],
  },
  {
    key: 'normalisation',
    course: 'dbms',
    title: 'Normalisation worksheet',
    description:
      'Take the unnormalised timetable sheet shared in class and bring it to third normal form. Show the functional dependencies you find, then list the final tables with sample rows. Upload your worksheet as Normalisation_Worksheet.pdf from your group leader account.',
    createdHoursAgo: 8 * 24,
    dueInHours: -24,
    submissionType: 'group',
    groupAcknowledgements: [
      { group: 'Atlas', hoursAgo: 40 },
      { group: 'Bravo', hoursAgo: 30 },
    ],
  },
  {
    key: 'queryMemo',
    course: 'dbms',
    title: 'Query performance memo',
    description:
      'Run EXPLAIN ANALYZE on the three slow queries from the lab handout. Add one useful index for each query, paste the before and after plans, and write a short recommendation on when an index is not worth its write cost. Share the memo as Query_Performance_Memo.pdf.',
    createdHoursAgo: 4 * 24,
    dueInHours: 30,
    submissionType: 'individual',
    confirmations: [
      { student: 'aarav', hoursAgo: 30 },
      { student: 'bhavna', hoursAgo: 28 },
      { student: 'eshan', hoursAgo: 22 },
      { student: 'harini', hoursAgo: 20 },
      { student: 'juhi', hoursAgo: 18 },
    ],
  },
  {
    key: 'portfolio',
    course: 'web',
    title: 'Responsive portfolio critique',
    description:
      'Pick two student portfolios from the showcase list and review each on layout, typography, contrast and mobile behaviour. Give three concrete improvements per site and upload your critique as Portfolio_Critique.pdf.',
    createdHoursAgo: 3 * 24,
    dueInHours: 4 * 24,
    submissionType: 'individual',
    confirmations: [
      { student: 'aarav', hoursAgo: 26 },
      { student: 'chirag', hoursAgo: 20 },
      { student: 'diya', hoursAgo: 12 },
    ],
  },
  {
    key: 'landingSprint',
    course: 'web',
    title: 'Team landing page sprint',
    description:
      'Build a responsive landing page for the placement portal using semantic HTML and component-based styling. The group leader should upload the deployed link and source archive as Landing_Sprint.zip.',
    createdHoursAgo: 2 * 24,
    dueInHours: 2 * 24,
    submissionType: 'group',
    groupAcknowledgements: [{ group: 'Atlas Web', hoursAgo: 18 }],
  },
  {
    key: 'scheduling',
    course: 'os',
    title: 'CPU scheduling worksheet',
    description:
      'Trace FCFS, SJF and Round Robin for the process table shared in the lab. Show the Gantt charts, waiting times and turnaround times, then explain which algorithm suited the workload and why. Upload as Scheduling_Worksheet.pdf.',
    createdHoursAgo: 24,
    dueInHours: 6,
    submissionType: 'individual',
    confirmations: [{ student: 'juhi', hoursAgo: 5 }],
  },
  {
    key: 'syncCaseStudy',
    course: 'os',
    title: 'Process synchronisation case study',
    description:
      'Choose a classic synchronisation problem, explain the race condition it models and write pseudocode for a semaphore or monitor based solution. The group leader uploads the case study as Synchronisation_CaseStudy.pdf.',
    createdHoursAgo: 12,
    dueInHours: 5 * 24,
    submissionType: 'group',
    groupAcknowledgements: [{ group: 'Kernel', hoursAgo: 4 }],
  },
];

/**
 * Replaces all application data with the demo dataset. Runs in a single
 * transaction, so a failure part way through leaves the previous data intact.
 */
export async function seedDatabase(pool: Pool, config: SeedConfig): Promise<SeedSummary> {
  const [professorHash, demoHash] = await Promise.all([
    hashPassword(config.seedAdminPassword, config.bcryptRounds),
    hashPassword(config.seedDemoPassword, config.bcryptRounds),
  ]);

  const now = Date.now();
  const at = (hoursFromNow: number): Date => new Date(now + hoursFromNow * HOUR);

  return withTransaction(pool, async (client) => {
    await client.query(
      `TRUNCATE TABLE group_acknowledgements, submissions, assignments, group_members, groups,
         course_enrollments, courses, users RESTART IDENTITY CASCADE`,
    );

    const primaryProfessor = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, email, student_code, role, password_hash)
       VALUES ($1, $2, NULL, 'professor', $3) RETURNING id`,
      [config.seedAdminName, config.seedAdminEmail, professorHash],
    );
    const professorIds = new Map<'primary' | 'second', string>();
    professorIds.set('primary', primaryProfessor.rows[0]!.id);

    const secondProfessor = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, email, student_code, role, password_hash)
       VALUES ($1, $2, NULL, 'professor', $3) RETURNING id`,
      [SECOND_PROFESSOR.fullName, SECOND_PROFESSOR.email, professorHash],
    );
    professorIds.set('second', secondProfessor.rows[0]!.id);

    const studentIds = new Map<StudentKey, string>();
    for (const student of STUDENTS) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO users (full_name, email, student_code, role, password_hash)
         VALUES ($1, $2, $3, 'student', $4) RETURNING id`,
        [student.fullName, emailFor(student.fullName), student.studentCode, demoHash],
      );
      studentIds.set(student.key, result.rows[0]!.id);
    }
    const studentId = (key: StudentKey): string => studentIds.get(key)!;

    const courseIds = new Map<CourseKey, string>();
    for (const course of COURSES) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO courses (code, title, description, professor_id)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [course.code, course.title, course.description, professorIds.get(course.professor)!],
      );
      const courseId = result.rows[0]!.id;
      courseIds.set(course.key, courseId);
      for (const student of course.students) {
        await client.query(
          'INSERT INTO course_enrollments (course_id, student_id) VALUES ($1, $2)',
          [courseId, studentId(student)],
        );
      }
    }

    const GROUP_JOINED_HOURS_AGO = 14 * 24;
    const groupIds = new Map<string, string>();
    for (const group of GROUPS) {
      const courseId = courseIds.get(group.course)!;
      const result = await client.query<{ id: string }>(
        `INSERT INTO groups (course_id, name, leader_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $4) RETURNING id`,
        [courseId, group.name, studentId(group.leader), at(-GROUP_JOINED_HOURS_AGO)],
      );
      const groupId = result.rows[0]!.id;
      groupIds.set(`${group.course}:${group.name}`, groupId);

      await client.query(
        `INSERT INTO group_members (group_id, course_id, student_id, joined_at)
         VALUES ($1, $2, $3, $4)`,
        [groupId, courseId, studentId(group.leader), at(-GROUP_JOINED_HOURS_AGO)],
      );
      for (const [index, member] of group.members.entries()) {
        await client.query(
          `INSERT INTO group_members (group_id, course_id, student_id, joined_at)
           VALUES ($1, $2, $3, $4)`,
          [groupId, courseId, studentId(member), at(-GROUP_JOINED_HOURS_AGO + (index + 1) * 3)],
        );
      }
    }

    let acknowledgementCount = 0;
    for (const assignment of ASSIGNMENTS) {
      const courseId = courseIds.get(assignment.course)!;
      const dueDate = at(assignment.dueInHours);
      const created = at(-assignment.createdHoursAgo);
      const result = await client.query<{ id: string }>(
        `INSERT INTO assignments
           (course_id, title, description, due_date, onedrive_link, submission_type, created_by,
            created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING id`,
        [
          courseId,
          assignment.title,
          assignment.description,
          dueDate,
          REAL_ONEDRIVE_LINK,
          assignment.submissionType,
          professorIds.get(assignment.course === 'os' ? 'second' : 'primary')!,
          created,
        ],
      );
      const assignmentId = result.rows[0]!.id;

      for (const confirmation of assignment.confirmations ?? []) {
        await client.query(
          'INSERT INTO submissions (assignment_id, student_id, confirmed_at) VALUES ($1, $2, $3)',
          [assignmentId, studentId(confirmation.student), at(-confirmation.hoursAgo)],
        );
        acknowledgementCount += 1;
      }

      for (const groupAck of assignment.groupAcknowledgements ?? []) {
        const groupId = groupIds.get(`${assignment.course}:${groupAck.group}`)!;
        const group = GROUPS.find(
          (candidate) =>
            candidate.course === assignment.course && candidate.name === groupAck.group,
        )!;
        await client.query(
          `INSERT INTO group_acknowledgements
             (assignment_id, group_id, course_id, acknowledged_by, acknowledged_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [assignmentId, groupId, courseId, studentId(group.leader), at(-groupAck.hoursAgo)],
        );
        acknowledgementCount += 1;
      }
    }

    return {
      professorEmail: config.seedAdminEmail,
      professorCount: 2,
      studentCount: STUDENTS.length,
      courseCount: COURSES.length,
      groupCount: GROUPS.length,
      assignmentCount: ASSIGNMENTS.length,
      acknowledgementCount,
    };
  });
}

/** True when this module is the process entry point (tsx src/db/seed.ts or node dist/db/seed.js). */
function isDirectRun(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && path.resolve(entry) === fileURLToPath(import.meta.url);
}

/** CLI wrapper: loads .env, refuses production by default, seeds and prints a summary. */
export async function runSeedFromEnv(): Promise<SeedSummary> {
  await import('dotenv/config');
  const { loadConfig } = await import('../config/env.js');
  const { createPool } = await import('./pool.js');
  const config = loadConfig();

  if (config.nodeEnv === 'production' && process.env.ALLOW_PRODUCTION_SEED !== 'true') {
    throw new Error(
      'Refusing to replace the database with demo data while NODE_ENV=production. Set ALLOW_PRODUCTION_SEED=true only if you are certain.',
    );
  }

  const pool = createPool({
    databaseUrl: config.databaseUrl,
    databaseSsl: config.databaseSsl,
    max: 2,
  });
  try {
    return await seedDatabase(pool, config);
  } finally {
    await pool.end();
  }
}

export function formatSeedSummary(summary: SeedSummary): string {
  return (
    `Seeded ${summary.professorCount} professors, ${summary.studentCount} students, ` +
    `${summary.courseCount} courses, ${summary.groupCount} groups, ` +
    `${summary.assignmentCount} assignments and ${summary.acknowledgementCount} acknowledgements.`
  );
}

if (isDirectRun()) {
  runSeedFromEnv()
    .then((summary) => {
      console.log(formatSeedSummary(summary));
      console.log(`Professor sign in: ${summary.professorEmail}`);
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
