import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import type { AppConfig } from '../config/env.js';
import { hashPassword } from '../lib/password.js';
import { withTransaction } from './query.js';

const HOUR = 60 * 60 * 1000;

export interface SeedSummary {
  adminEmail: string;
  studentCount: number;
  groupCount: number;
  assignmentCount: number;
  confirmationCount: number;
}

type SeedConfig = Pick<
  AppConfig,
  'seedAdminName' | 'seedAdminEmail' | 'seedAdminPassword' | 'seedDemoPassword' | 'bcryptRounds'
>;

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

interface SeedGroup {
  name: string;
  owner: StudentKey;
  /** Members in join order after the owner. */
  members: StudentKey[];
}

const GROUPS: SeedGroup[] = [
  { name: 'Atlas', owner: 'aarav', members: ['bhavna', 'chirag', 'diya'] },
  { name: 'Bravo', owner: 'eshan', members: ['farah', 'gaurav'] },
  { name: 'Charlie', owner: 'harini', members: ['imran'] },
];

interface SeedAssignment {
  key: string;
  title: string;
  description: string;
  onedriveLink: string;
  createdHoursAgo: number;
  dueInHours: number;
  target: { type: 'all' } | { type: 'groups'; groupNames: string[] };
  /** Confirmations keyed by student, with hours relative to now. Positive means after the due time only when dueInHours is negative. */
  confirmations: Array<{ student: StudentKey; hoursAgo: number }>;
}

const ASSIGNMENTS: SeedAssignment[] = [
  {
    key: 'erDiagram',
    title: 'ER diagram and schema report',
    description:
      'Model the campus placement portal as an entity relationship diagram. List every table, primary key and foreign key, then explain two relationships in a short paragraph. Export the final PDF as ER_Diagram_Report.pdf and keep the editable source in the same folder.',
    onedriveLink: 'https://1drv.ms/f/s!Ajoineazy-demo-er-diagram',
    createdHoursAgo: 12 * 24,
    dueInHours: -3 * 24,
    target: { type: 'all' },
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
    title: 'Normalisation worksheet',
    description:
      'Take the unnormalised timetable sheet shared in class and bring it to third normal form. Show the functional dependencies you find, then list the final tables with sample rows. Upload your worksheet as Normalisation_Worksheet.pdf.',
    onedriveLink: 'https://1drv.ms/f/s!Ajoineazy-demo-normalisation',
    createdHoursAgo: 8 * 24,
    dueInHours: -24,
    target: { type: 'groups', groupNames: ['Atlas', 'Bravo'] },
    confirmations: [
      { student: 'aarav', hoursAgo: 50 },
      { student: 'bhavna', hoursAgo: 44 },
      { student: 'eshan', hoursAgo: 40 },
      { student: 'farah', hoursAgo: 6 },
    ],
  },
  {
    key: 'queryMemo',
    title: 'Query performance memo',
    description:
      'Run EXPLAIN ANALYZE on the three slow queries from the lab handout. Add one useful index for each query, paste the before and after plans, and write a short recommendation on when an index is not worth its write cost. Share the memo as Query_Performance_Memo.pdf.',
    onedriveLink: 'https://1drv.ms/f/s!Ajoineazy-demo-query-memo',
    createdHoursAgo: 4 * 24,
    dueInHours: 30,
    target: { type: 'all' },
    confirmations: [
      { student: 'aarav', hoursAgo: 30 },
      { student: 'bhavna', hoursAgo: 28 },
      { student: 'eshan', hoursAgo: 22 },
      { student: 'harini', hoursAgo: 20 },
      { student: 'juhi', hoursAgo: 18 },
    ],
  },
  {
    key: 'transactions',
    title: 'Transaction and isolation essay',
    description:
      'Explain how PostgreSQL prevents dirty reads, non repeatable reads and phantom reads. Use one concrete example from a group submission workflow and describe which isolation level you would choose and why. Keep the essay under 900 words and upload it as Isolation_Essay.pdf.',
    onedriveLink: 'https://1drv.ms/f/s!Ajoineazy-demo-isolation',
    createdHoursAgo: 2 * 24,
    dueInHours: 4 * 24,
    target: { type: 'groups', groupNames: ['Atlas', 'Charlie'] },
    confirmations: [
      { student: 'aarav', hoursAgo: 20 },
      { student: 'bhavna', hoursAgo: 16 },
      { student: 'chirag', hoursAgo: 14 },
      { student: 'harini', hoursAgo: 10 },
      { student: 'imran', hoursAgo: 8 },
    ],
  },
  {
    key: 'proposal',
    title: 'Final project proposal',
    description:
      'Submit a one page proposal for the final project. State the problem, the users, the data you will store and the three core screens. Add a simple wireframe sketch and a week by week plan up to the review date. Upload the proposal as Project_Proposal.pdf.',
    onedriveLink: 'https://1drv.ms/f/s!Ajoineazy-demo-project-proposal',
    createdHoursAgo: 24,
    dueInHours: 10 * 24,
    target: { type: 'all' },
    confirmations: [
      { student: 'lavanya', hoursAgo: 5 },
      { student: 'juhi', hoursAgo: 12 },
    ],
  },
];

/**
 * Replaces all application data with the demo dataset. Runs in a single
 * transaction, so a failure part way through leaves the previous data intact.
 */
export async function seedDatabase(pool: Pool, config: SeedConfig): Promise<SeedSummary> {
  const [adminHash, demoHash] = await Promise.all([
    hashPassword(config.seedAdminPassword, config.bcryptRounds),
    hashPassword(config.seedDemoPassword, config.bcryptRounds),
  ]);

  const now = Date.now();
  const at = (hoursFromNow: number): Date => new Date(now + hoursFromNow * HOUR);

  return withTransaction(pool, async (client) => {
    await client.query(
      'TRUNCATE TABLE submissions, assignment_groups, assignments, group_members, groups, users RESTART IDENTITY CASCADE',
    );

    const adminResult = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, email, student_code, role, password_hash)
       VALUES ($1, $2, NULL, 'admin', $3) RETURNING id`,
      [config.seedAdminName, config.seedAdminEmail, adminHash],
    );
    const adminId = adminResult.rows[0]!.id;

    const studentIds = new Map<StudentKey, string>();
    for (const student of STUDENTS) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO users (full_name, email, student_code, role, password_hash)
         VALUES ($1, $2, $3, 'student', $4) RETURNING id`,
        [student.fullName, emailFor(student.fullName), student.studentCode, demoHash],
      );
      studentIds.set(student.key, result.rows[0]!.id);
    }
    const idOf = (key: StudentKey): string => studentIds.get(key)!;

    const GROUP_JOINED_HOURS_AGO = 14 * 24;
    const groupIds = new Map<string, string>();
    for (const group of GROUPS) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO groups (name, owner_id, created_at, updated_at)
         VALUES ($1, $2, $3, $3) RETURNING id`,
        [group.name, idOf(group.owner), at(-GROUP_JOINED_HOURS_AGO)],
      );
      const groupId = result.rows[0]!.id;
      groupIds.set(group.name, groupId);

      await client.query(
        'INSERT INTO group_members (group_id, student_id, joined_at) VALUES ($1, $2, $3)',
        [groupId, idOf(group.owner), at(-GROUP_JOINED_HOURS_AGO)],
      );
      // Each member joined three hours after the one before, so ownership transfer is predictable.
      for (const [index, member] of group.members.entries()) {
        await client.query(
          'INSERT INTO group_members (group_id, student_id, joined_at) VALUES ($1, $2, $3)',
          [groupId, idOf(member), at(-GROUP_JOINED_HOURS_AGO + (index + 1) * 3)],
        );
      }
    }

    let confirmationCount = 0;
    for (const assignment of ASSIGNMENTS) {
      const dueDate = at(assignment.dueInHours);
      const created = at(-assignment.createdHoursAgo);
      const result = await client.query<{ id: string }>(
        `INSERT INTO assignments
           (title, description, due_date, onedrive_link, target_type, created_by, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
        [
          assignment.title,
          assignment.description,
          dueDate,
          assignment.onedriveLink,
          assignment.target.type,
          adminId,
          created,
        ],
      );
      const assignmentId = result.rows[0]!.id;

      if (assignment.target.type === 'groups') {
        for (const groupName of assignment.target.groupNames) {
          await client.query(
            'INSERT INTO assignment_groups (assignment_id, group_id) VALUES ($1, $2)',
            [assignmentId, groupIds.get(groupName)!],
          );
        }
      }

      for (const confirmation of assignment.confirmations) {
        await client.query(
          'INSERT INTO submissions (assignment_id, student_id, confirmed_at) VALUES ($1, $2, $3)',
          [assignmentId, idOf(confirmation.student), at(-confirmation.hoursAgo)],
        );
        confirmationCount += 1;
      }
    }

    return {
      adminEmail: config.seedAdminEmail,
      studentCount: STUDENTS.length,
      groupCount: GROUPS.length,
      assignmentCount: ASSIGNMENTS.length,
      confirmationCount,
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

if (isDirectRun()) {
  runSeedFromEnv()
    .then((summary) => {
      console.log(
        `Seeded ${summary.studentCount} students, ${summary.groupCount} groups, ${summary.assignmentCount} assignments and ${summary.confirmationCount} confirmations.`,
      );
      console.log(`Professor sign in: ${summary.adminEmail}`);
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
