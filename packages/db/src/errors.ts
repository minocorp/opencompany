import { DrizzleQueryError } from 'drizzle-orm';

/** Postgres refused a write because a unique constraint already holds the value. */
export function isUniqueViolation(error: unknown) {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === '23505';
}
