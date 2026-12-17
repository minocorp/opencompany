import { z } from 'zod';

export const Email = z.email('Enter a valid email');

export const NewPassword = z.string().min(10, 'Use at least 10 characters').max(256);

/** Said under every field that sets a password, so the rule reads the same everywhere. */
export const passwordHint = 'At least 10 characters.';

export const Name = (missing: string) => z.string().trim().min(1, missing).max(100);

/** A new password typed twice. Spread into an object schema, then `.refine(passwordsMatch, passwordMismatch)`. */
export const passwordPair = { newPassword: NewPassword, confirmPassword: z.string() };

export const passwordsMatch = (value: { newPassword: string; confirmPassword: string }) =>
  value.newPassword === value.confirmPassword;

export const passwordMismatch = {
  message: 'The passwords don’t match',
  path: ['confirmPassword'],
};
