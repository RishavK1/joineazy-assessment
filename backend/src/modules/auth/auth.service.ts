import type { Pool } from 'pg';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { signToken } from '../../lib/jwt.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { isUniqueViolation } from '../../lib/pgErrors.js';
import { findUserByEmail, insertStudent, toUserDto, type UserDto } from './auth.repository.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';

export interface AuthResult {
  token: string;
  user: UserDto;
}

interface DummyHashCache {
  rounds: number;
  hash: string;
}

let dummyHashCache: DummyHashCache | null = null;

/**
 * Comparing against a real hash when the email is unknown keeps the response
 * time of "no such account" close to "wrong password", so login timing does
 * not reveal which emails are registered.
 */
async function getDummyHash(rounds: number): Promise<string> {
  if (!dummyHashCache || dummyHashCache.rounds !== rounds) {
    dummyHashCache = {
      rounds,
      hash: await hashPassword('timing-equalisation-placeholder-value', rounds),
    };
  }
  return dummyHashCache.hash;
}

const INVALID_CREDENTIALS = 'Email or password is incorrect.';

export interface AuthService {
  register(input: RegisterInput): Promise<AuthResult>;
  login(input: LoginInput): Promise<AuthResult>;
}

export function createAuthService(deps: { pool: Pool; config: AppConfig }): AuthService {
  const { pool, config } = deps;

  return {
    async register(input) {
      const passwordHash = await hashPassword(input.password, config.bcryptRounds);
      try {
        const row = await insertStudent(pool, {
          fullName: input.fullName,
          email: input.email,
          studentCode: input.studentCode,
          passwordHash,
        });
        const user = toUserDto(row);
        return { token: signToken({ id: user.id, role: user.role }, config), user };
      } catch (error) {
        if (isUniqueViolation(error, 'users_email_key')) {
          const message = 'An account with this email already exists.';
          throw AppError.conflict('EMAIL_TAKEN', message, { email: message });
        }
        if (isUniqueViolation(error, 'users_student_code_key')) {
          const message = 'This student ID is already registered.';
          throw AppError.conflict('STUDENT_CODE_TAKEN', message, { studentCode: message });
        }
        throw error;
      }
    },

    async login(input) {
      const row = await findUserByEmail(pool, input.email);
      if (!row) {
        await verifyPassword(input.password, await getDummyHash(config.bcryptRounds));
        throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
      }
      const matches = await verifyPassword(input.password, row.password_hash);
      if (!matches) {
        throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
      }
      const user = toUserDto(row);
      return { token: signToken({ id: user.id, role: user.role }, config), user };
    },
  };
}
