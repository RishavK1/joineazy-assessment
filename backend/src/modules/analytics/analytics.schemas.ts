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

const optionalUuid = z.preprocess(
  (value) => (value === '' ? undefined : value),
  uuidSchema.optional(),
);

export const analyticsFilterQuerySchema = z.object({
  courseId: optionalUuid,
});

export const studentsQuerySchema = z.object({
  search: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(100, 'Search with 100 characters or fewer.').optional(),
  ),
  courseId: optionalUuid,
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
export type AnalyticsFilterQuery = z.infer<typeof analyticsFilterQuerySchema>;
