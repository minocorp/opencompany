import { ORPCError } from '@orpc/client';

export function errorCode(error: unknown) {
  return error instanceof ORPCError ? (error.code as string) : undefined;
}

export function errorMessage(error: unknown) {
  return error instanceof ORPCError && error.message ? error.message : 'Something went wrong';
}
