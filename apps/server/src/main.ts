import { serve } from '@hono/node-server';
import { connect, migrate } from '@opencompany/db';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createBroker } from './events/broker.ts';
import { createEventLog } from './events/log.ts';
import { createLifecycle } from './lifecycle.ts';
import { createLogger } from './lib/logger.ts';

const config = loadConfig();
const logger = createLogger(config.logLevel, !config.production);
const database = connect(config.databaseUrl);
await migrate(database.db);

const broker = createBroker(database.db, database.channel, logger);
await broker.start();

const lifecycle = createLifecycle();
const services = {
  db: database.db,
  events: createEventLog(database.db, broker),
  logger,
  secureCookies: config.publicUrl.protocol === 'https:',
};
const app = createApp(services, lifecycle, config.publicUrl.origin, config.webRoot);

const server = serve({ fetch: app.fetch, port: config.port }, ({ port }) => {
  logger.info({ port }, 'listening');
});

lifecycle.onShutdown(() => broker.stop());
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
