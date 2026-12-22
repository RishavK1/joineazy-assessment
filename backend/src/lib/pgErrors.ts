export interface PgError {
  code?: string;
  constraint?: string;
  detail?: string;
  table?: string;
}

/** Narrows an unknown thrown value to the subset of pg's DatabaseError we map. */
export function asPgError(error: unknown): PgError | null {
  if (error && typeof error === 'object' && 'code' in error) {
    return error as PgError;
  }
  return null;
}

export const PG_UNIQUE_VIOLATION = '23505';
export const PG_FOREIGN_KEY_VIOLATION = '23503';
export const PG_CHECK_VIOLATION = '23514';

export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const pgError = asPgError(error);
  return (
    pgError?.code === PG_UNIQUE_VIOLATION &&
    (constraint === undefined || pgError.constraint === constraint)
  );
}

export function isForeignKeyViolation(error: unknown): boolean {
  return asPgError(error)?.code === PG_FOREIGN_KEY_VIOLATION;
}
