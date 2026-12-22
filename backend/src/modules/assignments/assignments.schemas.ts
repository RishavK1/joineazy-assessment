import { z } from 'zod';
import {
  descriptionSchema,
  dueDateSchema,
  onedriveLinkSchema,
  titleSchema,
  uuidSchema,
} from '../../lib/fields.js';

export const assignmentIdParamsSchema = z.object({ id: uuidSchema });

/**
 * `groupIds` are validated as UUIDs, deduplicated and kept in first-seen order.
 * Existence is checked in the service inside the same transaction as the write.
 */
export const targetSchema = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal('all') }),
    z.object({
      type: z.literal('groups'),
      groupIds: z
        .array(uuidSchema, { error: 'Choose at least one group.' })
        .min(1, 'Choose at least one group.')
        .max(100, 'Choose 100 groups or fewer.')
        .transform((ids) => [...new Set(ids)]),
    }),
  ],
  { error: 'Choose all students or specific groups.' },
);

export type AssignmentTarget = z.infer<typeof targetSchema>;

export const createAssignmentSchema = z.object({
  title: titleSchema,
  description: descriptionSchema,
  dueDate: dueDateSchema,
  onedriveLink: onedriveLinkSchema,
  target: targetSchema,
});

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

/**
 * PATCH accepts any subset of the create fields but at least one. Unknown keys
 * are stripped; `dueDate` stays a Date so the service can compare instants.
 */
export const updateAssignmentSchema = z
  .object({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    dueDate: dueDateSchema.optional(),
    onedriveLink: onedriveLinkSchema.optional(),
    target: targetSchema.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Send at least one field to change.',
  });

export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>;
