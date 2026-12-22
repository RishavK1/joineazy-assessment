import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, type ErrorFields } from '../lib/errors.js';

export interface ErrorBody {
  error: {
    code: string;
    message: string;
    fields?: ErrorFields;
    details?: Record<string, unknown>;
  };
}

export interface MappedError {
  status: number;
  body: ErrorBody;
}

interface HttpishError extends Error {
  type?: string;
  status?: number;
  statusCode?: number;
  expose?: boolean;
}

const INTERNAL_ERROR: MappedError = {
  status: 500,
  body: { error: { code: 'INTERNAL', message: 'Something went wrong on our side. Try again.' } },
};

/**
 * Translates any thrown value into the response envelope. Only AppError and
 * known body-parser failures are exposed; everything else becomes a generic 500.
 */
export function mapError(error: unknown): MappedError {
  if (error instanceof AppError) {
    const body: ErrorBody = { error: { code: error.code, message: error.message } };
    if (error.fields) body.error.fields = error.fields;
    if (error.details) body.error.details = error.details;
    return { status: error.status, body };
  }

  const candidate = error as HttpishError | undefined;
  if (candidate && typeof candidate === 'object') {
    if (candidate.type === 'entity.parse.failed') {
      return {
        status: 400,
        body: { error: { code: 'BAD_REQUEST', message: 'Request body is not valid JSON.' } },
      };
    }
    if (candidate.type === 'entity.too.large') {
      return {
        status: 413,
        body: { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } },
      };
    }
    if (candidate.type === 'charset.unsupported' || candidate.type === 'encoding.unsupported') {
      return {
        status: 415,
        body: {
          error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Use UTF-8 encoded JSON.' },
        },
      };
    }
  }

  return INTERNAL_ERROR;
}

export interface ErrorHandlerOptions {
  logErrors?: boolean;
}

export function errorHandler(options: ErrorHandlerOptions = {}): ErrorRequestHandler {
  const logErrors = options.logErrors ?? true;

  return (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const mapped = mapError(error);
    if (mapped.status >= 500 && logErrors) {
      const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
      console.error(
        JSON.stringify({
          level: 'error',
          requestId: req.requestId,
          method: req.method,
          path: req.originalUrl,
          status: mapped.status,
          code: mapped.body.error.code,
          detail,
        }),
      );
    }

    res.status(mapped.status).json(mapped.body);
  };
}

/** JSON 404 for anything that did not match a route. */
export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'This API route does not exist.' },
  });
};
