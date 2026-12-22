import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema } from './schemas';

const validRegistration = {
  fullName: 'Aarav Nair',
  email: 'aarav.nair@college.test',
  studentCode: '2023UCS1001',
  password: 'namaste 2026',
  confirmPassword: 'namaste 2026',
};

function registerError(result: ReturnType<typeof registerSchema.safeParse>, field: string) {
  if (result.success) return null;
  return result.error.issues.find((issue) => issue.path[0] === field)?.message ?? null;
}

describe('Auth schema parity with the server', () => {
  it('folds control characters in full names', () => {
    const result = registerSchema.safeParse({ ...validRegistration, fullName: 'A\u0000' });
    expect(registerError(result, 'fullName')).toBe(
      'Enter your full name using 2 to 80 characters.',
    );
  });

  it('limits passwords to 72 UTF-8 bytes rather than 72 characters', () => {
    const exact = `${'🔐'.repeat(17)}abcd`;
    expect(new TextEncoder().encode(exact)).toHaveLength(72);
    const accepted = registerSchema.safeParse({
      ...validRegistration,
      password: exact,
      confirmPassword: exact,
    });
    expect(accepted.success).toBe(true);

    const emojiOver = '🔐'.repeat(19);
    const rejected = registerSchema.safeParse({
      ...validRegistration,
      password: emojiOver,
      confirmPassword: emojiOver,
    });
    expect(registerError(rejected, 'password')).toBe('Use 72 bytes or fewer for your password.');

    const asciiOver = 'a'.repeat(73);
    const asciiRejected = registerSchema.safeParse({
      ...validRegistration,
      password: asciiOver,
      confirmPassword: asciiOver,
    });
    expect(registerError(asciiRejected, 'password')).toBe(
      'Use 72 bytes or fewer for your password.',
    );
  });

  it('uses the same strict email check as the server for both forms', () => {
    const bad = 'aarav..nair@college.test';
    const register = registerSchema.safeParse({ ...validRegistration, email: bad });
    expect(registerError(register, 'email')).toBe('Enter a valid email address.');

    const login = loginSchema.safeParse({ email: bad, password: 'namaste 2026' });
    expect(login.success ? null : login.error.issues[0]?.message).toBe(
      'Enter a valid email address.',
    );
  });

  it('caps the sign-in password at the same 200 characters as the server', () => {
    const parsed = loginSchema.safeParse({
      email: 'aarav.nair@college.test',
      password: 'a'.repeat(201),
    });
    expect(parsed.success ? null : parsed.error.issues[0]?.message).toBe('Enter your password.');
  });

  it('checks the email length limit after trimming', () => {
    const longValid = `${'a'.repeat(60)}@${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.com`;
    expect(longValid).toHaveLength(247);

    const parsed = loginSchema.safeParse({
      email: `     ${longValid}     `,
      password: 'namaste 2026',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBe(longValid);
  });
});
