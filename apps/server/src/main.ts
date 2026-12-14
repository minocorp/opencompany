import { serve } from '@hono/node-server';
import { connect, migrate } from '@opencompany/db';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createBroker } from './events/broker.ts';
import { createEventLog } from './events/log.ts';
import { createLifecycle } from './lifecycle.ts';
import { createLogger } from './lib/logger.ts';
import { createLive } from './live/live.ts';
import { createPush, pushSubject } from './notifications/push.ts';
import { createJanitor } from './storage/janitor.ts';
import { createStorage } from './storage/storage.ts';

const config = loadConfig();
const logger = createLogger(config.logLevel, !config.production);
const database = connect(config.databaseUrl);
await migrate(database.db);

const broker = createBroker(database.db, database.channel, logger);
await broker.start();
const live = createLive(database.db, database.channel, logger);
await live.start();
const storage = createStorage(config.storage);
const janitor = createJanitor(database.db, storage, logger);
janitor.start();

const lifecycle = createLifecycle();
const services = {
  db: database.db,
  events: createEventLog(database.db, broker),
  logger,
  live,
  secureCookies: config.publicUrl.protocol === 'https:',
  storage,
  push: createPush(database.db, logger, { subject: pushSubject(config.publicUrl) }),
  maxUploadBytes: config.maxUploadBytes,
};
const app = createApp(services, lifecycle, config.publicUrl.origin, config.webRoot);

const server = serve({ fetch: app.fetch, port: config.port }, ({ port }) => {
  logger.info({ port }, 'listening');
});

lifecycle.onShutdown(() => broker.stop());
lifecycle.onShutdown(() => live.stop());
lifecycle.onShutdown(() => janitor.stop());
lifecycle.onShutdown(() => new Promise<void>((resolve) => server.close(() => resolve())));
lifecycle.onShutdown(database.close);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    logger.info({ signal }, 'shutting down');
    setTimeout(() => process.exit(1), 10_000).unref();
    await lifecycle.shutdown();
    process.exit(0);
  });
}
