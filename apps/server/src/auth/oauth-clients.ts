import { and, eq, lt, notExists } from 'drizzle-orm';
import { z } from 'zod';
import { oauthClients, oauthConnections } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import { name } from '../lib/text.ts';
import type { FetchClientDocument } from './client-documents.ts';
import { generateToken } from './token.ts';

/**
 * Apps get a client_id in one of two ways. With a metadata document (CIMD) the client_id is an
 * https URL that serves the app's name and redirect URIs, so the app proves its domain. With
 * dynamic registration (DCR) the app posts the same details and gets a random id.
 */
export type OAuthClient = { id: string; name: string; redirectUris: string[]; verified: boolean };

const minute = 60_000;
const documentLifetime = { min: 5 * minute, max: 24 * 60 * minute, fallback: 60 * minute };
const unusedLifetime = 24 * 60 * minute;

const loopbacks = new Set(['localhost', '127.0.0.1', '[::1]']);
const blockedSchemes = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'about:', 'blob:']);

function parse(value: string) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

const isLoopback = (url: URL) => url.protocol === 'http:' && loopbacks.has(url.hostname);

/** https, http on a loopback address, or an app's own scheme such as `cursor://`. */
export function isRedirectUri(value: string) {
  const url = parse(value);
  if (!url || url.hash) return false;
  if (url.protocol === 'https:') return true;
  if (url.protocol === 'http:') return loopbacks.has(url.hostname);
  return !blockedSchemes.has(url.protocol);
}

/** Exact match, except that loopback addresses may use any port (RFC 8252 §7.3). */
export function allowsRedirect(client: OAuthClient, value: string) {
  if (client.redirectUris.includes(value)) return true;
  const given = parse(value);
  if (!given || !isLoopback(given)) return false;
  const portless = (url: URL) => {
    const copy = new URL(url);
    copy.port = '';
    return copy.href;
  };
  return client.redirectUris.some((candidate) => {
    const allowed = parse(candidate);
    return allowed !== null && isLoopback(allowed) && portless(allowed) === portless(given);
  });
}

/** Where the app lives: its document's host, or where it sends people back to. */
export function hostOf(client: Pick<OAuthClient, 'id' | 'redirectUris'>) {
  const url = parse(isDocumentId(client.id) ? client.id : (client.redirectUris[0] ?? ''));
  return url?.host || url?.protocol.replace(/:$/, '') || '';
}

/** An https URL with a path, in normal form, without a fragment or credentials (CIMD §3). */
export function isDocumentId(id: string) {
  const url = parse(id);
  return (
    url !== null &&
    url.protocol === 'https:' &&
    url.pathname !== '/' &&
    url.href === id &&
    !id.includes('#') &&
    !url.username &&
    !url.password
  );
}

const Document = z.object({
  client_id: z.string(),
  client_name: name(200).optional(),
  redirect_uris: z.array(z.string()).min(1).max(20),
  token_endpoint_auth_method: z.string().optional(),
});

export const Registration = z.looseObject({
  redirect_uris: z.array(z.string().max(2000)).min(1).max(20),
  client_name: z.string().trim().max(200).optional(),
});

type Row = typeof oauthClients.$inferSelect;

const toClient = (row: Row): OAuthClient => ({
  id: row.id,
  name: row.name,
  redirectUris: row.redirectUris,
  verified: isDocumentId(row.id),
});

export async function findClient(db: Database, fetchDocument: FetchClientDocument, id: string) {
  const [stored] = await db.select().from(oauthClients).where(eq(oauthClients.id, id));
  if (!isDocumentId(id)) return stored ? toClient(stored) : null;
  if (stored?.refreshAt && stored.refreshAt > new Date()) return toClient(stored);

  const fetched = await fetchDocument(id).catch(() => null);
  const parsed = Document.safeParse(fetched?.document);
  if (!fetched || !parsed.success || !isPublicClientDocument(id, parsed.data))
    return stored ? toClient(stored) : null;

  const lifetime =
    fetched.maxAge === null
      ? documentLifetime.fallback
      : Math.min(Math.max(fetched.maxAge * 1000, documentLifetime.min), documentLifetime.max);
  const values = {
    name: parsed.data.client_name ?? new URL(id).host,
    redirectUris: parsed.data.redirect_uris,
    refreshAt: new Date(Date.now() + lifetime),
  };
  const [row] = await db
    .insert(oauthClients)
    .values({ id, ...values })
    .onConflictDoUpdate({ target: oauthClients.id, set: values })
    .returning();
  return toClient(row!);
}

/** Apps with a document hold no secret, so they sign in to the token endpoint with `none`. */
function isPublicClientDocument(id: string, document: z.infer<typeof Document>) {
  return (
    document.client_id === id &&
    document.redirect_uris.every(isRedirectUri) &&
    (document.token_endpoint_auth_method ?? 'none') === 'none'
  );
}

export async function registerClient(db: Database, registration: z.infer<typeof Registration>) {
  const [row] = await db
    .insert(oauthClients)
    .values({
      id: generateToken(),
      name: registration.client_name || 'Unnamed app',
      redirectUris: registration.redirect_uris,
    })
    .returning();
  return row!;
}

/** Apps nobody connected within a day: registrations that went nowhere and stale documents. */
export async function purgeUnusedClients(db: Database) {
  await db
    .delete(oauthClients)
    .where(
      and(
        lt(oauthClients.createdAt, new Date(Date.now() - unusedLifetime)),
        notExists(
          db
            .select({ id: oauthConnections.id })
            .from(oauthConnections)
            .where(eq(oauthConnections.clientId, oauthClients.id)),
        ),
      ),
    );
}
