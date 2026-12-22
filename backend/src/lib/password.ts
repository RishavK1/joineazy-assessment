import bcrypt from 'bcryptjs';

/** bcrypt ignores bytes past 72, so callers validate the 72 character limit first. */
export function hashPassword(password: string, rounds: number): Promise<string> {
  return bcrypt.hash(password, rounds);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
