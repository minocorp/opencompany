import type { Context } from 'hono';
import type { z } from 'zod';

export async function parseJson<Schema extends z.ZodType>(c: Context, schema: Schema) {
  return schema.safeParse(await c.req.json().catch(() => null));
}

export function invalidInput(c: Context, error: z.ZodError) {
  return c.json({ error: 'invalid_input', issues: error.issues }, 400);
}
