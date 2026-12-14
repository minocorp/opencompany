import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '@opencompany/db';
import { botManifests, bots, users } from '@opencompany/db/schema';
import { grantedScopes, Manifest, type Scope } from '../modules/bots/manifest.ts';
import { validateApiKey } from './api-keys.ts';
import { isDelegatedToken, validateDelegatedToken } from './delegated.ts';
import { sessionCookie } from './cookie.ts';
import { validateSession } from './sessions.ts';

export const MemberKind = z.enum(['human', 'bot']);

export const memberKind = sql<z.infer<typeof MemberKind>>`${users.kind}`;

export const Actor = z.object({
  id: z.uuid(),
  kind: z.enum(['human', 'bot', 'guest']),
  name: z.string(),
  email: z.email().nullable(),
});

export type Grant = {
  botId: string;
  workspaceId: string;
  scopes: Scope[];
  keyId: string | null;
  apiCallsPerDay: number | null;
};

export type Actor = z.infer<typeof Actor> & { sessionId: string | null; grant: Grant | null };

export type MemberActor = Actor & { kind: z.infer<typeof MemberKind> };

export async function identify(headers: Headers, db: Database): Promise<Actor | null> {
  const bearer = bearerToken(headers);
  if (bearer) return identifyBearer(db, bearer);

  const token = sessionCookie.read(headers);
  const session = token ? await validateSession(db, token) : null;
  return session && toActor(session.user, session.sessionId, null);
}

async function identifyBearer(db: Database, bearer: string): Promise<Actor | null> {
  if (isDelegatedToken(bearer)) {
    const delegated = await validateDelegatedToken(db, bearer);
    if (!delegated) return null;
    const bot = await botGrant(db, delegated.botId);
    if (!bot) return null;
    const allowed = new Set<string>(delegated.scopes);
    return toActor(delegated.user, null, {
      ...bot,
      scopes: bot.scopes.filter((scope) => allowed.has(scope)),
    });
  }
  const key = await validateApiKey(db, bearer);
  if (!key) return null;
  const grant = key.user.kind === 'bot' ? await botGrant(db, key.user.id) : null;
  return toActor(key.user, null, grant && { ...grant, keyId: key.id });
}

export async function botGrant(db: Database, botId: string): Promise<Grant | null> {
  const [bot] = await db
    .select({
      workspaceId: bots.workspaceId,
      manifest: botManifests.manifest,
      apiCallsPerDay: bots.apiCallsPerDay,
    })
    .from(bots)
    .leftJoin(botManifests, eq(botManifests.id, bots.manifestId))
    .where(eq(bots.userId, botId));
  if (!bot) return null;
  const manifest = bot.manifest ? Manifest.parse(bot.manifest) : null;
  return {
    botId,
    workspaceId: bot.workspaceId,
    scopes: grantedScopes(manifest),
    keyId: null,
    apiCallsPerDay: bot.apiCallsPerDay,
  };
}

function bearerToken(headers: Headers) {
  const [scheme, token] = headers.get('authorization')?.split(' ') ?? [];
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

function toActor(
  user: Omit<Actor, 'sessionId' | 'grant'>,
  sessionId: string | null,
  grant: Grant | null,
): Actor {
  return { id: user.id, kind: user.kind, name: user.name, email: user.email, sessionId, grant };
}
