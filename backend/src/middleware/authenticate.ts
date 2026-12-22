import type { RequestHandler } from 'express';
import type { Pool } from 'pg';
import type { AppConfig } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { verifyToken, type Role } from '../lib/jwt.js';

export interface AuthDeps {
  pool: Pool;
  config: AppConfig;
}

interface UserLookupRow {
  id: string;
  role: Role;
  full_name: string;
  email: string;
  student_code: string | null;
  created_at: Date;
}

/**
 * Verifies the Bearer token and then loads the user from the database on every
 * request. The database row, not the token claims, is the source of truth for
 * role and existence, so deleted accounts lose access immediately.
 */
export function createAuthenticate({ pool, config }: AuthDeps): RequestHandler {
  return async (req, _res, next) => {
    try {
      const header = req.header('authorization');
      if (!header) {
        throw AppError.unauthorized('Sign in to continue.');
      }
      const parts = header.trim().split(/\s+/);
      if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer') {
        throw AppError.unauthorized('Sign in to continue.');
      }
      const payload = verifyToken(parts[1]!, config);

      const result = await pool.query<UserLookupRow>(
        'SELECT id, role, full_name, email, student_code, created_at FROM users WHERE id = $1',
        [payload.id],
      );
      const row = result.rows[0];
      if (!row) {
        throw AppError.unauthorized('Your session has expired. Sign in again.');
      }

      req.user = {
        id: row.id,
        role: row.role,
        fullName: row.full_name,
        email: row.email,
        studentCode: row.student_code,
        createdAt: row.created_at.toISOString(),
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Route guard: must run after createAuthenticate. */
export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(AppError.unauthorized('Sign in to continue.'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(AppError.forbidden('This area is not available for your account.'));
      return;
    }
    next();
  };
}
