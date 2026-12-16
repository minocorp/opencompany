import { ORPCError } from '@orpc/client';
import { toast } from 'sonner';

export function errorCode(error: unknown) {
  return error instanceof ORPCError ? (error.code as string) : undefined;
}

export function errorMessage(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'Something went wrong';
}

export function toastError(error: unknown) {
  toast.error(errorMessage(error));
}
