import jwt from 'jsonwebtoken';
import type { AppConfig } from '../config/env.js';
import { AppError } from './errors.js';

export type Role = 'student' | 'professor';

export interface TokenPayload {
  id: string;
  role: Role;
}

type SigningConfig = Pick<AppConfig, 'jwtSecret' | 'jwtExpiresIn'>;
type VerificationConfig = Pick<AppConfig, 'jwtSecret'>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function signToken(payload: TokenPayload, config: SigningConfig): string {
  return jwt.sign({ role: payload.role }, config.jwtSecret, {
    subject: payload.id,
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

/**
 * Verifies signature and expiry, pins the algorithm to HS256 so `alg: none`
 * and algorithm-confusion tokens are rejected, and checks the claim shapes.
 */
export function verifyToken(token: string, config: VerificationConfig): TokenPayload {
  let decoded: string | jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw AppError.unauthorized('Your session has expired. Sign in again.');
  }

  if (typeof decoded === 'string' || typeof decoded.sub !== 'string') {
    throw AppError.unauthorized('Your session has expired. Sign in again.');
  }
  if (!UUID_PATTERN.test(decoded.sub)) {
    throw AppError.unauthorized('Your session has expired. Sign in again.');
  }
  const role = (decoded as jwt.JwtPayload).role;
  if (role !== 'student' && role !== 'professor') {
    throw AppError.unauthorized('Your session has expired. Sign in again.');
  }

  return { id: decoded.sub, role };
}
