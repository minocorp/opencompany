import { PGlite } from '@electric-sql/pglite';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { RouterClient } from '@orpc/server';
import { migrate, type Channel } from '@opencompany/db';
import { drizzle } from 'drizzle-orm/pglite';
import { pino } from 'pino';
import { createApp } from '../app.ts';
import { createBroker } from '../events/broker.ts';
import { createEventLog } from '../events/log.ts';
import { createLifecycle } from '../lifecycle.ts';
import type { Router } from '../orpc/router.ts';

export const origin = 'http://localhost';

export const json = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export async function createHarness() {
  const pglite = new PGlite();
  const db = drizzle({ client: pglite });
  await migrate(db);

  const channel: Channel = {
    async notify(name, payload) {
      await pglite.query('select pg_notify($1, $2)', [name, payload]);
    },
    async listen(name, onMessage, onConnect) {
      const unlisten = await pglite.listen(name, onMessage);
      onConnect();
      return () => unlisten();
    },
  };

  async function startInstance() {
    const logger = pino({ level: process.env.TEST_LOG_LEVEL ?? 'silent' });
    const broker = createBroker(db, channel, logger);
    await broker.start();

    const lifecycle = createLifecycle();
    lifecycle.onShutdown(() => broker.stop());

    const services = { db, events: createEventLog(db, broker), logger, secureCookies: false };
    const app = createApp(services, lifecycle, origin);

    const fetch = async (input: string | URL | Request, init?: RequestInit) =>
      app.fetch(
        input instanceof Request
          ? new Request(input, init)
          : new Request(new URL(input, origin), init),
      );

    const client = (headers: Record<string, string>): RouterClient<Router> =>
      createORPCClient(new RPCLink({ origin, url: '/rpc', fetch, headers }));

    async function signUp(email: string) {
      const response = await fetch(
        '/auth/sign-up',
        json({ name: email.split('@')[0], email, password: 'correct-horse-battery' }),
      );
      const cookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
      return { response, cookie, rpc: client({ cookie, origin }) };
    }

    async function connectMcp(token: string) {
      const mcp = new Client({ name: 'test-agent', version: '0.0.0' });
      await mcp.connect(
        new StreamableHTTPClientTransport(new URL('/mcp', origin), {
          fetch,
          requestInit: { headers: { authorization: `Bearer ${token}` } },
        }),
      );
      return mcp;
    }

    return { lifecycle, fetch, client, signUp, connectMcp };
  }

  return { db, startInstance, ...(await startInstance()) };
}
