export type ErrorFields = Record<string, string>;

/**
 * An error that is safe to show to the client. Anything else that reaches the
 * error handler is treated as an internal failure and hidden behind a generic 500.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: ErrorFields;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: ErrorFields,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.details = details;
  }

  static validation(fields: ErrorFields, message = 'Check the highlighted fields.'): AppError {
    return new AppError(422, 'VALIDATION_ERROR', message, fields);
  }

  static badRequest(message = 'The request could not be read.'): AppError {
    return new AppError(400, 'BAD_REQUEST', message);
  }

  static unauthorized(message = 'Sign in to continue.'): AppError {
    return new AppError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = 'You do not have access to this area.'): AppError {
    return new AppError(403, 'FORBIDDEN', message);
  }

  static notFound(code: string, message: string): AppError {
    return new AppError(404, code, message);
  }

  static conflict(
    code: string,
    message: string,
    fields?: ErrorFields,
    details?: Record<string, unknown>,
  ): AppError {
    return new AppError(409, code, message, fields, details);
  }

  static tooManyRequests(message = 'Too many attempts. Try again in a minute.'): AppError {
    return new AppError(429, 'RATE_LIMITED', message);
  }
}
