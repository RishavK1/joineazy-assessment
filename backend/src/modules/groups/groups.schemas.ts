import { z } from 'zod';
import { groupNameSchema, identifierSchema, uuidSchema } from '../../lib/fields.js';

export const groupIdParamsSchema = z.object({ id: uuidSchema });
export const groupMemberParamsSchema = z.object({ id: uuidSchema, studentId: uuidSchema });

export const groupNameBodySchema = z.object({ name: groupNameSchema });
export type GroupNameInput = z.infer<typeof groupNameBodySchema>;

export const addMemberBodySchema = z.object({ identifier: identifierSchema });
export type AddMemberInput = z.infer<typeof addMemberBodySchema>;
