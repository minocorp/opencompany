import { z } from 'zod';

export const Email = z.email('Enter a valid email');

export const NewPassword = z.string().min(10, 'Use at least 10 characters').max(256);

export const Name = (missing: string) => z.string().trim().min(1, missing).max(100);
