import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AppConfig } from '../config/env.js';
import { AppError } from '../lib/errors.js';

export interface RateLimiters {
  global: RequestHandler;
  auth: RequestHandler;
  register: RequestHandler;
  confirm: RequestHandler;
}

const passThrough: RequestHandler = (_req, _res, next) => next();

/**
 * In-memory rate limits, scoped per app instance. This is deliberate for a
 * single-instance deployment; a multi-instance deployment would swap the store
 * for Redis (documented in the README).
 */
export function createRateLimiters(config: AppConfig): RateLimiters {
  if (config.rateLimitDisabled) {
    return { global: passThrough, auth: passThrough, register: passThrough, confirm: passThrough };
  }

  const make = (windowMinutes: number, limit: number): RequestHandler =>
    rateLimit({
      windowMs: windowMinutes * 60 * 1000,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) => {
        next(AppError.tooManyRequests());
      },
    });

  return {
    global: make(15, 300),
    auth: make(15, 20),
    register: make(60, 10),
    confirm: make(15, 60),
  };
}
