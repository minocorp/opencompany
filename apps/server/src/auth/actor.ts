import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '@opencompany/db';
import { botManifests, bots, users } from '@opencompany/db/schema';
import { grantedScopes, type Scope } from '../modules/bots/manifest.ts';
import { validateApiKey } from './api-keys.ts';
import { sessionCookie } from './cookie.ts';
import { validateAccessToken } from './oauth.ts';
import { appSessionPrefix, validateSession } from './sessions.ts';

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

/** An app a person connected with OAuth, acting as them; read only unless `write`. */
export type Connection = { id: string; clientId: string; write: boolean };

export type Actor = z.infer<typeof Actor> & {
  sessionId: string | null;
  grant: Grant | null;
  connection: Connection | null;
};

export type MemberActor = Actor & { kind: z.infer<typeof MemberKind> };

/** Pass `renewed` where the response can set a cookie; only then is a cookie session extended. */
export async function identify(
  headers: Headers,
  db: Database,
  renewed?: (token: string, expiresAt: Date) => void,
): Promise<Actor | null> {
  const bearer = bearerToken(headers);
  if (bearer?.startsWith(appSessionPrefix)) return identifySession(db, bearer, true);
  if (bearer) return identifyBearer(db, bearer);

  const token = sessionCookie.read(headers);
  if (!token) return null;
  return identifySession(db, token, renewed !== undefined, renewed);
}

async function identifySession(
  db: Database,
  token: string,
  renew: boolean,
  renewed?: (token: string, expiresAt: Date) => void,
) {
  const session = await validateSession(db, token, { renew });
  if (!session) return null;
  if (session.renewed) renewed?.(token, session.renewed);
  return toActor(session.user, session.sessionId, null);
}

/** OAuth access tokens are only for /mcp, which checks them with this instead of `identify`. */
export async function identifyConnection(db: Database, token: string): Promise<Actor | null> {
  const found = await validateAccessToken(db, token);
  if (!found) return null;
  const { id, clientId, write } = found.connection;
  return { ...toActor(found.user, null, null), connection: { id, clientId, write } };
}

async function identifyBearer(db: Database, bearer: string): Promise<Actor | null> {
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
  return {
    botId,
    workspaceId: bot.workspaceId,
    scopes: grantedScopes(bot.manifest),
    keyId: null,
    apiCallsPerDay: bot.apiCallsPerDay,
  };
}

export function bearerToken(headers: Headers) {
  const [scheme, token] = headers.get('authorization')?.split(' ') ?? [];
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

function toActor(
  user: z.infer<typeof Actor>,
  sessionId: string | null,
  grant: Grant | null,
): Actor {
  return {
    id: user.id,
    kind: user.kind,
    name: user.name,
    email: user.email,
    sessionId,
    grant,
    connection: null,
  };
}
