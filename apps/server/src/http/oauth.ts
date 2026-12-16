import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { sessionCookie } from '../auth/cookie.ts';
import { Challenge } from '../auth/desktop.ts';
import { approve, redeemCode, refresh, revoke } from '../auth/oauth.ts';
import {
  allowsRedirect,
  findClient,
  hostOf,
  isRedirectUri,
  Registration,
  registerClient,
  type OAuthClient,
} from '../auth/oauth-clients.ts';
import { validateSession } from '../auth/sessions.ts';
import type { Services } from '../services.ts';

/**
 * opencompany is its own OAuth authorization server for /mcp (MCP authorization, 2026-07-28).
 * Apps find it from the 401 on /mcp, get a client_id from a metadata document or by registering,
 * send the person to /authorize in the web app, and trade the code for tokens here.
 */
export const protectedResourceMetadataUrl = (issuer: string) =>
  `${issuer}/.well-known/oauth-protected-resource/mcp`;

const scopes = ['read', 'write'];

const noStore = { 'Cache-Control': 'no-store', Pragma: 'no-cache' };

const Params = z.looseObject({
  client_id: z.string().min(1).max(2000),
  redirect_uri: z.string().min(1).max(2000),
  response_type: z.string().optional(),
  code_challenge: z.string().optional(),
  code_challenge_method: z.string().optional(),
  state: z.string().max(2000).optional(),
  scope: z.string().max(2000).optional(),
  resource: z.string().max(2000).optional(),
});

const Decision = z.object({
  params: z.record(z.string(), z.string()),
  allow: z.boolean(),
  write: z.boolean(),
});

type Checked =
  | { kind: 'invalid'; error: 'invalid_request' | 'invalid_client' | 'invalid_redirect_uri' }
  | { kind: 'redirect'; url: string }
  | {
      kind: 'ok';
      client: OAuthClient;
      redirectUri: string;
      state: string | undefined;
      challenge: string;
      write: boolean;
    };

export function oauth(services: Services) {
  const { db, publicUrl: issuer, fetchClientDocument } = services;
  const resource = `${issuer}/mcp`;

  const resourceMetadata = {
    resource,
    authorization_servers: [issuer],
    scopes_supported: scopes,
    bearer_methods_supported: ['header'],
    resource_name: 'opencompany',
  };
  const serverMetadata = {
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    scopes_supported: scopes,
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };

  function isResource(value: string) {
    try {
      const url = new URL(value);
      return `${url.origin}${url.pathname.replace(/\/$/, '')}` === resource;
    } catch {
      return false;
    }
  }

  function callback(redirectUri: string, values: Record<string, string | undefined>) {
    const url = new URL(redirectUri);
    for (const [key, value] of Object.entries(values))
      if (value !== undefined) url.searchParams.set(key, value);
    url.searchParams.set('iss', issuer);
    return url.href;
  }

  /** Until the client and redirect URI check out, errors go to the person, never to the URI. */
  async function check(input: unknown): Promise<Checked> {
    const parsed = Params.safeParse(input);
    if (!parsed.success) return { kind: 'invalid', error: 'invalid_request' };
    const params = parsed.data;
    const client = await findClient(db, fetchClientDocument, params.client_id);
    if (!client) return { kind: 'invalid', error: 'invalid_client' };
    if (!allowsRedirect(client, params.redirect_uri))
      return { kind: 'invalid', error: 'invalid_redirect_uri' };
    const back = (error: string) => ({
      kind: 'redirect' as const,
      url: callback(params.redirect_uri, { error, state: params.state }),
    });
    if (params.response_type !== 'code') return back('unsupported_response_type');
    const challenge = Challenge.safeParse(params.code_challenge);
    if (params.code_challenge_method !== 'S256' || !challenge.success)
      return back('invalid_request');
    if (params.resource !== undefined && !isResource(params.resource))
      return back('invalid_target');
    const requested = new Set(params.scope?.split(' '));
    return {
      kind: 'ok',
      client,
      redirectUri: params.redirect_uri,
      state: params.state,
      challenge: challenge.data,
      write: !requested.has('read') || requested.has('write'),
    };
  }

  async function signedIn(c: Context) {
    const token = sessionCookie.read(c.req.raw.headers);
    const session = token ? await validateSession(db, token) : null;
    return session?.user.kind === 'human' ? session.user : null;
  }

  const wellKnown = new Hono()
    .use(cors())
    .get('/oauth-protected-resource', (c) => c.json(resourceMetadata))
    .get('/oauth-protected-resource/mcp', (c) => c.json(resourceMetadata))
    .get('/oauth-authorization-server', (c) => c.json(serverMetadata));

  const endpoints = new Hono()
    .use('/token', cors())
    .use('/register', cors())
    .use('/revoke', cors())
    .post('/token', async (c) => {
      const form = await formOf(c);
      const fail = (error: string) => c.json({ error }, 400, noStore);
      if (form.resource !== undefined && !isResource(form.resource)) return fail('invalid_target');
      if (!form.client_id) return fail('invalid_request');
      if (form.grant_type === 'authorization_code') {
        if (!form.code || !form.redirect_uri || !form.code_verifier) return fail('invalid_request');
        const tokens = await redeemCode(db, {
          code: form.code,
          clientId: form.client_id,
          redirectUri: form.redirect_uri,
          verifier: form.code_verifier,
        });
        return tokens ? c.json(tokens, 200, noStore) : fail('invalid_grant');
      }
      if (form.grant_type === 'refresh_token') {
        if (!form.refresh_token) return fail('invalid_request');
        const tokens = await refresh(db, { token: form.refresh_token, clientId: form.client_id });
        return tokens ? c.json(tokens, 200, noStore) : fail('invalid_grant');
      }
      return fail('unsupported_grant_type');
    })
    .post('/register', async (c) => {
      const input = Registration.safeParse(await c.req.json().catch(() => null));
      if (!input.success) return c.json({ error: 'invalid_client_metadata' }, 400);
      if (!input.data.redirect_uris.every(isRedirectUri))
        return c.json({ error: 'invalid_redirect_uri' }, 400);
      const client = await registerClient(db, input.data);
      return c.json(
        {
          ...input.data,
          client_id: client.id,
          client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
          client_name: client.name,
          redirect_uris: client.redirectUris,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        },
        201,
        noStore,
      );
    })
    .post('/revoke', async (c) => {
      const form = await formOf(c);
      if (form.token) await revoke(db, form.token);
      return c.body(null, 200);
    });

  /** Called by the consent page in the web app, with the person's session. */
  const consent = new Hono()
    .post('/check', async (c) => {
      if (!(await signedIn(c))) return c.json({ error: 'unauthorized' }, 401);
      const checked = await check(await c.req.json().catch(() => null));
      if (checked.kind === 'invalid') return c.json({ error: checked.error }, 400);
      if (checked.kind === 'redirect') return c.json({ redirect: checked.url });
      const { client } = checked;
      return c.json({
        client: { name: client.name, host: hostOf(client), verified: client.verified },
        write: checked.write,
      });
    })
    .post('/', async (c) => {
      const person = await signedIn(c);
      if (!person) return c.json({ error: 'unauthorized' }, 401);
      const decision = Decision.safeParse(await c.req.json().catch(() => null));
      if (!decision.success) return c.json({ error: 'invalid_request' }, 400);
      const checked = await check(decision.data.params);
      if (checked.kind === 'invalid') return c.json({ error: checked.error }, 400);
      if (checked.kind === 'redirect') return c.json({ redirect: checked.url });
      if (!decision.data.allow)
        return c.json({
          redirect: callback(checked.redirectUri, { error: 'access_denied', state: checked.state }),
        });
      const code = await approve(db, {
        userId: person.id,
        clientId: checked.client.id,
        write: checked.write && decision.data.write,
        challenge: checked.challenge,
        redirectUri: checked.redirectUri,
      });
      return c.json({ redirect: callback(checked.redirectUri, { code, state: checked.state }) });
    });

  return { wellKnown, endpoints, consent };
}

async function formOf(c: Context) {
  const json = c.req.header('content-type')?.includes('application/json');
  const body = (
    json ? await c.req.json().catch(() => ({})) : await c.req.parseBody().catch(() => ({}))
  ) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(body).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  ) as Partial<Record<string, string>>;
}
