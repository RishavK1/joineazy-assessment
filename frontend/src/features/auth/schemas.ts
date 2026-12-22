import { z } from 'zod';
import { collapseWhitespace } from '../../lib/text';

const emailField = z
  .string()
  .trim()
  .min(1, 'Enter your email address.')
  .max(254, 'Enter an email address with 254 characters or fewer.')
  .pipe(z.email('Enter a valid email address.'));

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Enter your password.').max(200, 'Enter your password.'),
});

export type LoginValues = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    fullName: z.string().refine((value) => {
      const collapsed = collapseWhitespace(value);
      return collapsed.length >= 2 && collapsed.length <= 80 && /\p{L}/u.test(collapsed);
    }, 'Enter your full name using 2 to 80 characters.'),
    email: emailField,
    studentCode: z
      .string()
      .refine(
        (value) => /^[A-Za-z0-9][A-Za-z0-9_-]{2,19}$/.test(value.trim()),
        'Use 3 to 20 letters, numbers, hyphens or underscores for the student ID.',
      ),
    password: z
      .string()
      .min(8, 'Use at least 8 characters for your password.')
      .refine(
        (value) => new TextEncoder().encode(value).length <= 72,
        'Use 72 bytes or fewer for your password.',
      )
      .refine((value) => value.trim().length > 0, 'Enter a password.'),
    confirmPassword: z.string().min(1, 'Re-enter your password.'),
  })
  .superRefine((values, ctx) => {
    if (values.confirmPassword.length > 0 && values.confirmPassword !== values.password) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Passwords do not match.',
      });
    }
  });

export type RegisterValues = z.infer<typeof registerSchema>;
