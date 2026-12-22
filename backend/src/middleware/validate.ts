import type { Request, RequestHandler } from 'express';
import type { ZodError, ZodType } from 'zod';
import { AppError, type ErrorFields } from '../lib/errors.js';

export interface ValidationSchemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

function collectFields(error: ZodError, target: ErrorFields): void {
  for (const issue of error.issues) {
    // Array indexes are dropped so `target.groupIds.0` reports on `target.groupIds`.
    const parts = issue.path.filter((part) => typeof part !== 'number').map(String);
    const key = parts.length > 0 ? parts.join('.') : '_form';
    if (!(key in target)) {
      target[key] = issue.message;
    }
  }
}

/** Express 5 exposes req.query as a prototype getter, so parsed values replace it via defineProperty. */
function replaceQuery(req: Request, value: unknown): void {
  Object.defineProperty(req, 'query', {
    value,
    writable: true,
    configurable: true,
    enumerable: true,
  });
}

/**
 * Runs zod schemas against params, query and body. On success the parsed and
 * normalised values replace the raw input, so controllers never see unvalidated data.
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    const fields: ErrorFields = {};

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (result.success) {
        req.params = result.data as Request['params'];
      } else {
        collectFields(result.error, fields);
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (result.success) {
        replaceQuery(req, result.data);
      } else {
        collectFields(result.error, fields);
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (result.success) {
        req.body = result.data;
      } else {
        collectFields(result.error, fields);
      }
    }

    if (Object.keys(fields).length > 0) {
      next(AppError.validation(fields));
      return;
    }
    next();
  };
}
