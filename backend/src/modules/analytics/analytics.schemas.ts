import { z } from 'zod';
import { uuidSchema } from '../../lib/fields.js';

export const studentIdParamsSchema = z.object({ id: uuidSchema });

export const STUDENT_STATUSES = [
  'complete',
  'in_progress',
  'not_started',
  'no_assignments',
] as const;
export type StudentProgressStatus = (typeof STUDENT_STATUSES)[number];

/** Empty strings arrive from cleared search boxes; treat them as "no filter". */
const optionalQueryString = (max: number, message: string) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max, message).optional(),
  );

export const studentsQuerySchema = z.object({
  search: optionalQueryString(100, 'Search with 100 characters or fewer.').transform((value) =>
    value === '' ? undefined : value,
  ),
  groupId: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.union([uuidSchema, z.literal('none')], { error: 'Choose a group or no group.' }).optional(),
  ),
  status: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(STUDENT_STATUSES, { error: 'Choose a valid student status.' }).optional(),
  ),
  page: z.coerce
    .number({ error: 'Enter a page number of 1 or more.' })
    .int('Enter a page number of 1 or more.')
    .min(1, 'Enter a page number of 1 or more.')
    .default(1),
  limit: z.coerce
    .number({ error: 'Choose a page size from 1 to 50.' })
    .int('Choose a page size from 1 to 50.')
    .min(1, 'Choose a page size from 1 to 50.')
    .max(50, 'Choose a page size from 1 to 50.')
    .default(20),
});

export type StudentsQuery = z.infer<typeof studentsQuerySchema>;
