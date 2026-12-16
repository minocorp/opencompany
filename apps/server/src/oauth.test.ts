import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientMetadata,
  type OAuthDiscoveryState,
  type OAuthClientProvider,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from '@modelcontextprotocol/client';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { oauthTokens } from '@opencompany/db/schema';
import { fetchClientDocument } from './auth/client-documents.ts';
import { isPublicAddress } from './lib/addresses.ts';
import { purgeExpiredTokens } from './auth/oauth.ts';
import { createHarness, origin, type Harness } from './testing/harness.ts';

/** An MCP client such as Claude: it keeps what the OAuth flow hands it in memory. */
class App implements OAuthClientProvider {
  authorization: URL | null = null;
  information: StoredOAuthClientInformation | undefined;
  stored: StoredOAuthTokens | undefined;
  verifier = '';
  discovery: OAuthDiscoveryState | undefined;

  readonly redirectUrl: string;
  readonly clientMetadataUrl?: string;

  constructor(redirectUrl: string, clientMetadataUrl?: string) {
    this.redirectUrl = redirectUrl;
    if (clientMetadataUrl) this.clientMetadataUrl = clientMetadataUrl;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: 'Test agent',
      redirect_uris: [this.redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }
  clientInformation() {
    return this.information;
  }
  saveClientInformation(information: StoredOAuthClientInformation) {
    this.information = information;
  }
  tokens() {
    return this.stored;
  }
  saveTokens(tokens: StoredOAuthTokens) {
    this.stored = tokens;
  }
  redirectToAuthorization(url: URL) {
    this.authorization = url;
  }
  saveCodeVerifier(verifier: string) {
    this.verifier = verifier;
  }
  codeVerifier() {
    return this.verifier;
  }
  saveDiscoveryState(state: OAuthDiscoveryState) {
    this.discovery = state;
  }
  discoveryState() {
    return this.discovery;
  }
}

describe('mcp oauth', () => {
  let t: Harness;
  let mino: Awaited<ReturnType<typeof t.signUp>>;

  beforeAll(async () => {
    t = await createHarness();
    mino = await t.signUp('mino@example.com');
    await mino.rpc.workspaces.create({ name: 'minocorp', slug: 'minocorp' });
  });

  const transportFor = (app: App) =>
    new StreamableHTTPClientTransport(new URL('/mcp', origin), {
      authProvider: app,
      fetch: t.fetch,
    });

  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    t.fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const asMino = () => ({ cookie: mino.cookie, origin });

  const decide = (params: Record<string, string>, choice: { allow: boolean; write: boolean }) =>
    post('/oauth/authorize', { params, ...choice }, asMino());

  /** Runs the whole flow: the app is turned away, the person approves, the app comes back. */
  async function connect(app: App, write = true) {
    const first = transportFor(app);
    await expect(new Client({ name: 'agent', version: '0' }).connect(first)).rejects.toThrow(
      UnauthorizedError,
    );
    const params = Object.fromEntries(app.authorization!.searchParams);
    const response = await decide(params, { allow: true, write });
    const { redirect } = (await response.json()) as { redirect: string };
    await first.finishAuth(new URL(redirect).searchParams);
    const client = new Client({ name: 'agent', version: '0' });
    await client.connect(transportFor(app));
    return { client, params, redirect: new URL(redirect) };
  }

  const toolNames = async (client: Client) =>
    (await client.listTools()).tools.map((tool) => tool.name);

  it('points apps from /mcp to its metadata', async () => {
    const response = await t.fetch('/mcp', { method: 'POST' });
    expect(response.status).toBe(401);
    expect(response.headers.get('www-authenticate')).toBe(
      `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="read write"`,
    );

    const resource = await t.fetch('/.well-known/oauth-protected-resource/mcp');
    expect(resource.headers.get('access-control-allow-origin')).toBe('*');
    expect(await resource.json()).toMatchObject({
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
    });
    const server = await (await t.fetch('/.well-known/oauth-authorization-server')).json();
    expect(server).toMatchObject({
      issuer: origin,
      authorization_endpoint: `${origin}/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });

  it('connects a registered app that acts as the person', async () => {
    const app = new App('https://agent.example/callback');
    const { client, params, redirect } = await connect(app);
    expect(params).toMatchObject({
      response_type: 'code',
      code_challenge_method: 'S256',
      resource: `${origin}/mcp`,
      scope: 'read write',
    });
    expect(redirect.searchParams.get('iss')).toBe(origin);
    expect(app.stored).toMatchObject({ token_type: 'Bearer', scope: 'read write' });

    const names = await toolNames(client);
    expect(names).toEqual(expect.arrayContaining(['users_me', 'workspaces_create']));
    expect(names).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^(account|apiKeys|connections|bots_keys)_/)]),
    );
    const me = await client.callTool({ name: 'users_me', arguments: {} });
    expect(me.structuredContent).toMatchObject({ email: 'mino@example.com' });
    await client.close();

    const rpc = await t.fetch('/rpc/users/me', {
      method: 'POST',
      headers: { authorization: `Bearer ${app.stored!.access_token}` },
    });
    expect(rpc.status).toBe(401);
  });

  it('connects an app by its metadata document, on any loopback port', async () => {
    const documentUrl = 'https://agent.example/oauth/client.json';
    t.clientDocuments.set(documentUrl, {
      client_id: documentUrl,
      client_name: 'Document agent',
      client_uri: 'https://agent.example',
      redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
    const app = new App('http://127.0.0.1:43210/callback', documentUrl);
    const { client, params } = await connect(app);
    expect(params.client_id).toBe(documentUrl);
    expect(await toolNames(client)).toContain('workspaces_list');
    await client.close();

    expect(await mino.rpc.connections.list()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Document agent', host: 'agent.example', verified: true }),
      ]),
    );
  });

  it('keeps a read-only app to reading', async () => {
    const app = new App('https://reader.example/callback');
    const { client } = await connect(app, false);
    expect(app.stored?.scope).toBe('read');
    const names = await toolNames(client);
    expect(names).toEqual(expect.arrayContaining(['users_me', 'workspaces_list']));
    expect(names).not.toContain('workspaces_create');
    await expect(
      client.callTool({ name: 'workspaces_create', arguments: { name: 'nope', slug: 'nope' } }),
    ).rejects.toThrow('Tool workspaces_create not found');
    await client.close();
  });

  it('keeps a connected app from managing how people and bots get in', async () => {
    const app = new App('https://manager.example/callback');
    const { client } = await connect(app);
    const names = await toolNames(client);
    expect(names).toEqual(expect.arrayContaining(['bots_list', 'bots_get', 'channels_create']));
    expect(
      names.filter((name) =>
        /^(invitations|webhooks|callLinks)_|^bots_(update|regenerateSecret)$/.test(name),
      ),
    ).toEqual([]);
    await client.close();
  });

  it('refuses bodies larger than any real request', async () => {
    const big = 'x'.repeat(65 * 1024);
    const registered = await post('/oauth/register', {
      redirect_uris: ['https://big.example/callback'],
      client_name: big,
    });
    expect(registered.status).toBe(413);
    const token = await t.fetch('/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: big }).toString(),
    });
    expect(token.status).toBe(413);

    const key = await mino.rpc.apiKeys.create({ name: 'Big bodies' });
    const call = await t.fetch('/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${key.token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'users_me', arguments: { padding: 'x'.repeat(2 * 1024 * 1024) } },
      }),
    });
    expect(call.status).toBe(413);
  });

  it('turns back requests it cannot trust', async () => {
    const app = new App('https://checks.example/callback');
    await expect(
      new Client({ name: 'agent', version: '0' }).connect(transportFor(app)),
    ).rejects.toThrow(UnauthorizedError);
    const params = Object.fromEntries(app.authorization!.searchParams);
    const check = (given: Record<string, string>) =>
      post('/oauth/authorize/check', given, asMino());

    expect(await (await check(params)).json()).toMatchObject({
      client: { name: 'Test agent', host: 'checks.example', verified: false },
      write: true,
    });
    const withSecret = 'https://secret.example/client.json';
    t.clientDocuments.set(withSecret, {
      client_id: withSecret,
      redirect_uris: ['https://checks.example/callback'],
      token_endpoint_auth_method: 'client_secret_basic',
    });
    for (const client_id of ['unknown', withSecret, 'https://agent.example/oauth/client.json#x'])
      expect(await (await check({ ...params, client_id })).json()).toEqual({
        error: 'invalid_client',
      });
    expect(
      await (await check({ ...params, redirect_uri: 'https://evil.example/callback' })).json(),
    ).toEqual({ error: 'invalid_redirect_uri' });

    const { code_challenge: _, ...withoutPkce } = params;
    const { redirect } = (await (await check(withoutPkce)).json()) as { redirect: string };
    const back = new URL(redirect);
    expect(back.origin + back.pathname).toBe('https://checks.example/callback');
    expect(Object.fromEntries(back.searchParams)).toEqual({
      error: 'invalid_request',
      state: params.state,
      iss: origin,
    });

    const denied = (await (await decide(params, { allow: false, write: true })).json()) as {
      redirect: string;
    };
    expect(new URL(denied.redirect).searchParams.get('error')).toBe('access_denied');

    const signedOut = await post('/oauth/authorize/check', params);
    expect(signedOut.status).toBe(401);
  });

  it('tells public addresses from private ones', () => {
    for (const address of ['160.79.104.10', '1.1.1.1', '2607:6bc0::10'])
      expect(isPublicAddress(address)).toBe(true);
    for (const address of [
      '127.0.0.1',
      '10.0.0.1',
      '169.254.169.254',
      '::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:a00:1',
    ])
      expect(isPublicAddress(address)).toBe(false);
  });

  it('fetches metadata documents only over https from public addresses', async () => {
    await expect(fetchClientDocument('http://agent.example/client.json')).rejects.toThrow(
      'served over https',
    );
    await expect(fetchClientDocument('https://localhost/client.json')).rejects.toThrow(
      'public addresses',
    );
    await expect(fetchClientDocument('https://[::1]/client.json')).rejects.toThrow(
      'public addresses',
    );
  });

  it('rotates refresh tokens and ends the family when one is reused', async () => {
    const app = new App('https://refresh.example/callback');
    const { client } = await connect(app);
    await client.close();
    const clientId = app.information!.client_id;
    const refresh = (token: string) =>
      t.fetch('/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: token,
          client_id: clientId,
        }),
      });

    const first = app.stored!.refresh_token!;
    const rotated = await refresh(first);
    expect(rotated.status).toBe(200);
    expect(rotated.headers.get('cache-control')).toBe('no-store');
    const next = (await rotated.json()) as { refresh_token: string; access_token: string };
    expect(next.refresh_token).not.toBe(first);

    const reused = await refresh(first);
    expect(reused.status).toBe(400);
    expect(await reused.json()).toEqual({ error: 'invalid_grant' });
    expect((await refresh(next.refresh_token)).status).toBe(400);
    const dead = await t.fetch('/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${next.access_token}` },
    });
    expect(dead.status).toBe(401);
    expect(dead.headers.get('www-authenticate')).toMatch(/error="invalid_token"/);
  });

  it('stops an app when the person disconnects it', async () => {
    const app = new App('https://revoked.example/callback');
    const { client } = await connect(app);
    await client.close();
    const connection = (await mino.rpc.connections.list()).find(
      ({ host }) => host === 'revoked.example',
    );
    expect(connection).toMatchObject({ name: 'Test agent', write: true, verified: false });
    await mino.rpc.connections.revoke({ id: connection!.id });
    const response = await t.fetch('/mcp', {
      method: 'POST',
      headers: { authorization: `Bearer ${app.stored!.access_token}` },
    });
    expect(response.status).toBe(401);
  });

  it('forgets apps once all their tokens have expired', async () => {
    const app = new App('https://expired.example/callback');
    const { client } = await connect(app);
    await client.close();
    await t.db.update(oauthTokens).set({ expiresAt: new Date(0) });
    await purgeExpiredTokens(t.db);
    expect(await mino.rpc.connections.list()).toEqual([]);
  });
});
