import { z } from 'zod';

export const name = (max: number) => z.string().trim().min(1).max(max);

export const Description = z.string().max(100_000);

export function escapeLike(text: string) {
  return text.replaceAll(/[\\%_]/g, (character) => `\\${character}`);
}
