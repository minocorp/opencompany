import { z } from 'zod';
import type { Database } from '@opencompany/db';
import { validateApiKey } from './api-keys.ts';
import { sessionCookie } from './cookie.ts';
import { validateSession } from './sessions.ts';

export const Actor = z.object({
  id: z.uuid(),
  kind: z.enum(['human', 'bot']),
  name: z.string(),
  email: z.email().nullable(),
});

export type Actor = z.infer<typeof Actor>;

export async function identify(headers: Headers, db: Database): Promise<Actor | null> {
  const bearer = bearerToken(headers);
  if (bearer) return toActor(await validateApiKey(db, bearer));

  const session = sessionCookie.read(headers);
  return session ? toActor(await validateSession(db, session)) : null;
}

function bearerToken(headers: Headers) {
  const [scheme, token] = headers.get('authorization')?.split(' ') ?? [];
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

function toActor(user: Actor | null) {
  return user && { id: user.id, kind: user.kind, name: user.name, email: user.email };
}
