import { drizzle } from 'drizzle-orm/postgres-js';
import type { PgAsyncDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';

export type Database = PgAsyncDatabase<PgQueryResultHKT>;

export function connect(url: string): { db: Database; close: () => Promise<void> } {
  const db = drizzle({ connection: { url, onnotice: () => {} } });
  return { db, close: () => db.$client.end() };
}
