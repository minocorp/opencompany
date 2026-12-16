import { createORPCClient } from '@orpc/client';
import { RPCLink, type WebSocketLike } from '@orpc/client/websocket';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { WebSocket } from 'ws';
import type { ApiClient } from './orpc/router.ts';
import { createHarness, nextEvent, origin, type Harness } from './testing/harness.ts';

describe('rpc socket', () => {
  let t: Harness;
  let url: string;
  let owner: Awaited<ReturnType<Harness['signUp']>>;
  let workspaceId: string;
  const sockets: WebSocket[] = [];

  const open = (headers: Record<string, string>) => {
    const socket = new WebSocket(url, { headers });
    sockets.push(socket);
    return socket;
  };

  const handshake = (headers: Record<string, string>) =>
    new Promise<number>((resolve) => {
      const socket = open(headers);
      socket.on('open', () => resolve(101));
      socket.on('unexpected-response', (_request, response) => resolve(response.statusCode ?? 0));
    });

  const connect = (headers: Record<string, string>): ApiClient =>
    createORPCClient(new RPCLink({ connect: () => open(headers) as unknown as WebSocketLike }));

  beforeAll(async () => {
    t = await createHarness();
    url = `${(await t.listen()).replace('http:', 'ws:')}/rpc/socket`;
    owner = await t.signUp('owner@example.com');
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
  });

  afterAll(async () => {
    for (const socket of sockets) if (socket.readyState === WebSocket.OPEN) socket.terminate();
    await t.lifecycle.shutdown();
  });

  it('refuses handshakes from another origin', async () => {
    expect(await handshake({ origin: 'https://evil.example', cookie: owner.cookie })).toBe(403);
    expect(await handshake({ cookie: owner.cookie })).toBe(403);
    expect(await handshake({ origin, cookie: owner.cookie })).toBe(101);
  });

  it('answers a missing or bad session with UNAUTHORIZED', async () => {
    for (const headers of [{ origin }, { origin, cookie: 'oc_session=forged' }]) {
      await expect(connect(headers).events.subscribe({ workspaceId })).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      });
    }
  });

  it('streams events to a signed-in member', async () => {
    const client = connect({ origin, cookie: owner.cookie });
    const controller = new AbortController();
    const [last] = (await owner.rpc.events.list({ workspaceId, limit: 500 })).slice(-1);
    const stream = await client.events.subscribe(
      { workspaceId, after: last?.seq ?? 0 },
      { signal: controller.signal },
    );

    const bot = await owner.rpc.bots.create({ workspaceId, name: 'Live' });
    expect((await nextEvent(stream)).value).toMatchObject({
      type: 'bot.created',
      data: { botId: bot.id },
    });
    controller.abort();
  });

  it('carries only the streams', async () => {
    await expect(connect({ origin, cookie: owner.cookie }).users.me()).rejects.toMatchObject({
      response: { status: 404 },
    });
  });

  it('checks the session on every call, so signing out ends it', async () => {
    const person = await t.signUp('leaver@example.com');
    const client = connect({ origin, cookie: person.cookie });
    const first = await client.notifications.stream();
    expect((await first.next()).value).toMatchObject({ type: 'connected' });
    await first.return?.();

    await t.fetch('/auth/sign-out', { method: 'POST', headers: { cookie: person.cookie, origin } });
    await expect(client.notifications.stream()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
