import { serve } from '@hono/node-server';
import { pino } from 'pino';
import { createApns } from './apns.ts';
import { createRelay } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const logger = pino({ level: config.logLevel });
const apns = createApns(config.apns);
const relay = createRelay({ origin: config.origin, secret: config.secret, apns, logger });

const server = serve({ fetch: relay.fetch, port: config.port }, ({ port }) =>
  logger.info({ port }, 'push relay listening'),
);

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    server.close(() => {
      apns.close();
      process.exit(0);
    });
  });
