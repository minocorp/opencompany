import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrate as runMigrations } from 'drizzle-orm/pg-core';
import type { Database } from './client.ts';

export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

export async function migrate(db: Database) {
  await runMigrations(readMigrationFiles({ migrationsFolder }), db, { migrationsFolder });
}
