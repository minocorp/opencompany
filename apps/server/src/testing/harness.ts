import { mkdtemp } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { serve, type ServerType } from '@hono/node-server';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { migrate, type Channel } from '@opencompany/db';
import { drizzle } from 'drizzle-orm/pglite';
import { pino } from 'pino';
import { createApp } from '../app.ts';
import { createLifecycle } from '../lifecycle.ts';
import type { ApiClient } from '../orpc/router.ts';
import { createServices } from '../services.ts';
import { diskStorage } from '../storage/disk.ts';
import { createJanitor } from '../storage/janitor.ts';
import { createFakeMedia } from './media.ts';
import type { ExternalIdentity, IdentityProvider } from '../auth/google.ts';
import { generateToken } from '../auth/token.ts';
import type { FetchClientDocument } from '../auth/client-documents.ts';

export const origin = 'http://localhost';

export const json = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

type Sent = { to: string; subject: string; text: string; html: string };

type Pushed = {
  endpoint: string;
  payload: {
    title: string;
    body: string;
    url: string;
    tag: string;
    event: Record<string, unknown>;
    badge: number;
  };
  ttl: number | undefined;
};

export type Harness = Awaited<ReturnType<typeof createHarness>>;

export type Member = Awaited<ReturnType<Harness['join']>>;

export async function createHarness() {
  const storage = diskStorage(await mkdtemp(join(tmpdir(), 'opencompany-files-')));
  const pushed: Pushed[] = [];
  const mails: Sent[] = [];
  const mailer = { send: async (mail: Sent) => void mails.push(mail) };
  const googleAccounts = new Map<string, ExternalIdentity>();
  const clientDocuments = new Map<string, unknown>();
  const fetchClientDocument: FetchClientDocument = async (url) => {
    if (!clientDocuments.has(url)) throw new Error('not found');
    return { document: clientDocuments.get(url), maxAge: null };
  };
  const google: IdentityProvider = {
    async start() {
      const checks = { state: generateToken(), nonce: generateToken(), verifier: generateToken() };
      const url = new URL('https://accounts.google.test/authorize');
      url.searchParams.set('state', checks.state);
      return { url, checks };
    },
    async finish(callbackUrl, checks) {
      if (callbackUrl.searchParams.get('state') !== checks.state) throw new Error('state mismatch');
      const identity = googleAccounts.get(callbackUrl.searchParams.get('code') ?? '');
      if (!identity) throw new Error('unknown code');
      return identity;
    },
  };
  const received: { url: string; headers: Headers; body: string }[] = [];
  const responders = new Map<string, (body: unknown) => Response>();
  const receive = async (url: string, init: RequestInit) => {
    received.push({ url, headers: new Headers(init.headers), body: init.body as string });
    const respond = responders.get(url);
    if (respond) return respond(JSON.parse(init.body as string));
    return new Response(null, { status: url.includes('fail') ? 500 : 204 });
  };

  const send = async (
    subscription: { endpoint: string },
    payload?: string | Buffer | null,
    options?: { TTL?: number | undefined },
  ) => {
    pushed.push({
      endpoint: subscription.endpoint,
      payload: JSON.parse(String(payload)),
      ttl: options?.TTL,
    });
    return { statusCode: 201, body: '', headers: {} };
  };
  let accounts = 0;
  const pglite = new PGlite({ extensions: { pg_trgm } });
  const db = drizzle({ client: pglite });
  await migrate(db);

  const connected = new Set<() => void>();
  const channel: Channel = {
    async notify(name, payload) {
      await pglite.query('select pg_notify($1, $2)', [name, payload]);
    },
    async listen(name, onMessage, onConnect) {
      const unlisten = await pglite.listen(name, onMessage);
      onConnect();
      connected.add(onConnect);
      return () => {
        connected.delete(onConnect);
        return unlisten();
      };
    },
  };
  /** What a dropped and restored LISTEN connection looks like to the listeners. */
  const reconnectListeners = () => {
    for (const onConnect of connected) onConnect();
  };

  async function startInstance({
    webRoot,
    signUpMode = 'open',
    google: offersGoogle = true,
    publicOrigin = origin,
    botEventUrls = 'any',
  }: {
    webRoot?: string;
    botEventUrls?: 'public' | 'any';
    signUpMode?: 'open' | 'invite';
    google?: boolean;
    /** Where a real browser reaches this instance, for tests that drive one. */
    publicOrigin?: string;
  } = {}) {
    const fakeMedia = createFakeMedia();
    const {
      services,
      broker,
      live,
      desktop,
      revocations,
      bots,
      announce,
      inbox,
      collaboration,
      cycleClock,
      callKeeper,
    } = await createServices({
      db,
      channel,
      logger: pino({ level: process.env.TEST_LOG_LEVEL ?? 'silent' }),
      media: fakeMedia.media,
      secureCookies: false,
      storage,
      push: { subject: 'mailto:push@localhost', send },
      post: receive,
      publicUrl: publicOrigin,
      maxUploadBytes: 1024 * 1024,
      mailer,
      signUpMode,
      google: offersGoogle ? google : null,
      fetchClientDocument,
      botEventUrls,
    });
    const lifecycle = createLifecycle();
    lifecycle.onShutdown(() => bots.stop());
    lifecycle.onShutdown(() => collaboration.stop());
    lifecycle.onShutdown(() => broker.stop());
    lifecycle.onShutdown(() => live.stop());
    lifecycle.onShutdown(() => desktop.stop());
    lifecycle.onShutdown(() => revocations.stop());

    const { app, injectWebSocket } = createApp(services, lifecycle, publicOrigin, webRoot);

    async function listen(requestedPort = 0) {
      const server = await new Promise<ServerType>((resolve) => {
        const started: ServerType = serve(
          { fetch: app.fetch, port: requestedPort, hostname: '127.0.0.1' },
          () => resolve(started),
        );
      });
      injectWebSocket(server);
      const { port } = server.address() as AddressInfo;
      lifecycle.onShutdown(
        () =>
          new Promise<void>((resolve) => {
            server.close(() => resolve());
            (server as { closeAllConnections?: () => void }).closeAllConnections?.();
          }),
      );
      return `http://127.0.0.1:${port}`;
    }

    const fetch = async (input: string | URL | Request, init?: RequestInit) =>
      app.fetch(
        input instanceof Request
          ? new Request(input, init)
          : new Request(new URL(input, publicOrigin), init),
      );

    const client = (headers: Record<string, string>): ApiClient =>
      createORPCClient(new RPCLink({ origin: publicOrigin, url: '/rpc', fetch, headers }));

    async function signUp(email: string) {
      const response = await fetch(
        '/auth/sign-up',
        json({ name: email.split('@')[0], email, password: 'correct-horse-battery' }),
      );
      const cookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
      return { response, cookie, rpc: client({ cookie, origin: publicOrigin }) };
    }

    async function join(
      inviter: { rpc: ApiClient },
      workspaceId: string,
      { role = 'member' }: { role?: 'admin' | 'member' } = {},
    ) {
      const person = await signUp(`person${++accounts}@example.com`);
      const { token } = await inviter.rpc.invitations.create({ workspaceId, role });
      await person.rpc.invitations.accept({ token });
      const { id, name } = await person.rpc.users.me();
      return { ...person, id, name };
    }

    async function connectMcp(token: string) {
      const mcp = new Client({ name: 'test-agent', version: '0.0.0' });
      await mcp.connect(
        new StreamableHTTPClientTransport(new URL('/mcp', publicOrigin), {
          fetch,
          requestInit: { headers: { authorization: `Bearer ${token}` } },
        }),
      );
      return mcp;
    }

    return {
      lifecycle,
      live,
      collaboration,
      bots,
      announce,
      inbox,
      cycleClock,
      callKeeper: callKeeper!,
      media: fakeMedia,
      fetch,
      client,
      signUp,
      join,
      connectMcp,
      listen,
    };
  }

  const janitor = createJanitor(db, storage, pino({ level: 'silent' }));

  return {
    db,
    pushed,
    received,
    responders,
    mails,
    googleAccounts,
    clientDocuments,
    janitor,
    reconnectListeners,
    startInstance,
    ...(await startInstance()),
  };
}

export async function openRoom(
  { workspaceId, creator, joiner }: { workspaceId: string; creator: Member; joiner: Member },
  name: string,
  kind: 'public' | 'private' = 'public',
) {
  const created = await creator.rpc.channels.create({ workspaceId, name, kind });
  if (kind === 'public') await joiner.rpc.channels.join({ channelId: created.id });
  return created.id;
}

export async function nextEvent<Item extends object>(stream: AsyncIterator<Item>) {
  for (;;) {
    const result = await stream.next();
    if (result.done || 'seq' in result.value) return result;
  }
}
