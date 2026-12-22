import { z } from 'zod';
import {
  emailSchema,
  fullNameSchema,
  passwordSchema,
  studentCodeSchema,
} from '../../lib/fields.js';

/**
 * Registration always creates a student. Unknown keys (including a forged
 * `role`) are stripped by zod's default object behaviour before this reaches the service.
 */
export const registerSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  studentCode: studentCodeSchema,
  password: passwordSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string({ error: 'Enter your password.' })
    .min(1, 'Enter your password.')
    .max(200, 'Enter your password.'),
});

export type LoginInput = z.infer<typeof loginSchema>;
