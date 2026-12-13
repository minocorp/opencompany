import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import type { PgAsyncDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

export type Database = PgAsyncDatabase<PgQueryResultHKT>;

export type Channel = {
  notify(channel: string, payload: string): Promise<void>;
  listen(
    channel: string,
    onMessage: (payload: string) => void,
    onConnect: () => void,
  ): Promise<() => Promise<void>>;
};

export function connect(url: string) {
  const client = postgres(url, { onnotice: () => {} });
  const db: Database = drizzle({ client });

  const channel: Channel = {
    async notify(name, payload) {
      await client.notify(name, payload);
    },
    async listen(name, onMessage, onConnect) {
      const subscription = await client.listen(name, onMessage, onConnect);
      return () => subscription.unlisten();
    },
  };

  return { db, channel, close: () => client.end() };
}
