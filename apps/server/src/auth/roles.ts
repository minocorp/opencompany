import { z } from 'zod';

export const Role = z.enum(['owner', 'admin', 'member']);

export type Role = z.infer<typeof Role>;
