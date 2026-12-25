import { z } from 'zod';
import {
  descriptionSchema,
  dueDateSchema,
  onedriveLinkSchema,
  titleSchema,
  uuidSchema,
} from '../../lib/fields.js';

export const assignmentIdParamsSchema = z.object({ id: uuidSchema });

export const assignmentListQuerySchema = z.object({
  courseId: z.preprocess((value) => (value === '' ? undefined : value), uuidSchema.optional()),
});

export const SUBMISSION_TYPES = ['individual', 'group'] as const;
export type SubmissionType = (typeof SUBMISSION_TYPES)[number];

export const submissionTypeSchema = z.enum(SUBMISSION_TYPES, {
  error: 'Choose individual or group submission.',
});

export const createAssignmentSchema = z.object({
  courseId: uuidSchema,
  title: titleSchema,
  description: descriptionSchema,
  dueDate: dueDateSchema,
  onedriveLink: onedriveLinkSchema,
  submissionType: submissionTypeSchema,
});

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

export const updateAssignmentSchema = z
  .object({
    courseId: uuidSchema.optional(),
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    dueDate: dueDateSchema.optional(),
    onedriveLink: onedriveLinkSchema.optional(),
    submissionType: submissionTypeSchema.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Send at least one field to change.',
  });

export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>;
