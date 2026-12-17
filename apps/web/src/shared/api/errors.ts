import { ORPCError } from '@orpc/client';
import { toast } from 'sonner';

export function errorCode(error: unknown) {
  return error instanceof ORPCError ? (error.code as string) : undefined;
}

/** The server says the thing asked for does not exist, or is hidden from this user. */
export function isNotFound(error: unknown) {
  return errorCode(error) === 'NOT_FOUND';
}

export function errorMessage(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'Something went wrong';
}

export function toastError(error: unknown) {
  toast.error(errorMessage(error));
}
