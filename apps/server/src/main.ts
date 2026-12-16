import { serve } from '@hono/node-server';
import { connect, migrate } from '@opencompany/db';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createLifecycle } from './lifecycle.ts';
import { createLogger } from './lib/logger.ts';
import { pushSubject } from './notifications/push.ts';
import { createServices } from './services.ts';
import { createJanitor } from './storage/janitor.ts';
import { createStorage } from './storage/index.ts';
import { createMedia } from './modules/calls/media.ts';
import { createMailer } from './mail/mailer.ts';
import { createGoogle } from './auth/google.ts';
import { fetchClientDocument } from './auth/client-documents.ts';

const config = loadConfig();
const logger = createLogger(config.logLevel, !config.production);
const database = connect(config.databaseUrl);
await migrate(database.db);

const storage = createStorage(config.storage);
const {
  services,
  broker,
  live,
  desktop,
  revocations,
  bots,
  collaboration,
  cycleClock,
  callKeeper,
} = await createServices({
  db: database.db,
  channel: database.channel,
  logger,
  media: config.media ? createMedia(config.media) : null,
  secureCookies: config.publicUrl.protocol === 'https:',
  storage,
  push: { subject: pushSubject(config.publicUrl) },
  publicUrl: config.publicUrl.origin,
  maxUploadBytes: config.maxUploadBytes,
  mailer: config.mail ? createMailer(config.mail, logger) : null,
  signUpMode: config.signUpMode,
  google: config.google
    ? createGoogle({
        ...config.google,
        redirectUri: new URL('/auth/google/callback', config.publicUrl).href,
      })
    : null,
  fetchClientDocument,
  botEventUrls: config.botEventUrls,
});
const janitor = createJanitor(database.db, storage, logger);
janitor.start();
cycleClock.start();
callKeeper?.start();

const lifecycle = createLifecycle();
const { app, injectWebSocket } = createApp(
  services,
  lifecycle,
  config.publicUrl.origin,
  config.webRoot,
);

const server = serve({ fetch: app.fetch, port: config.port }, ({ port }) => {
  logger.info({ port }, 'listening');
});
injectWebSocket(server);

lifecycle.onShutdown(() => broker.stop());
lifecycle.onShutdown(() => live.stop());
lifecycle.onShutdown(() => desktop.stop());
lifecycle.onShutdown(() => revocations.stop());
lifecycle.onShutdown(() => janitor.stop());
lifecycle.onShutdown(() => bots.stop());
lifecycle.onShutdown(() => cycleClock.stop());
lifecycle.onShutdown(() => callKeeper?.stop());
lifecycle.onShutdown(() => collaboration.stop());
lifecycle.onShutdown(() => new Promise<void>((resolve) => server.close(() => resolve())));
lifecycle.onShutdown(database.close);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    logger.info({ signal }, 'shutting down');
    setTimeout(() => process.exit(1), 10_000).unref();
    lifecycle.shutdown().then(
      () => process.exit(0),
      (error: unknown) => {
        logger.error({ err: error }, 'shutdown failed');
        process.exit(1);
      },
    );
  });
}
