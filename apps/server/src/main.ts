import { serve } from '@hono/node-server';
import { connect, migrate } from '@opencompany/db';
import { createApp } from './app.ts';
import { createCollaboration } from './collaboration/collaboration.ts';
import { loadConfig } from './config.ts';
import { createBroker } from './events/broker.ts';
import { createEventLog } from './events/log.ts';
import { createLifecycle } from './lifecycle.ts';
import { createLogger } from './lib/logger.ts';
import { createLive } from './live/live.ts';
import { createDesktop } from './notifications/desktop.ts';
import { createPush, pushSubject } from './notifications/push.ts';
import { createJanitor } from './storage/janitor.ts';
import { createStorage } from './storage/storage.ts';
import { createAnnouncer } from './bots/announce.ts';
import { createBotPlatform } from './bots/platform.ts';
import { createResultHandler } from './modules/tools/results.ts';
import { createStreamCloser } from './modules/messages/streams.ts';
import { createInbox } from './notifications/inbox.ts';
import { createCycleClock } from './modules/cycles/clock.ts';
import { createCallKeeper } from './modules/calls/keeper.ts';
import { createMedia } from './modules/calls/media.ts';
import { createMailer } from './mail/mailer.ts';
import { createGoogle } from './auth/google.ts';
import { fetchClientDocument } from './auth/client-documents.ts';

const config = loadConfig();
const logger = createLogger(config.logLevel, !config.production);
const database = connect(config.databaseUrl);
await migrate(database.db);

const broker = createBroker(database.db, database.channel, logger);
await broker.start();
const live = createLive(database.db, database.channel, logger);
await live.start();
const desktop = createDesktop(database.db, database.channel, logger);
await desktop.start();
const storage = createStorage(config.storage);
const janitor = createJanitor(database.db, storage, logger);
const events = createEventLog(database.db, broker);
const inbox = createInbox(database.db, events, logger);
const bots = createBotPlatform({
  db: database.db,
  channel: database.channel,
  logger,
  events,
  broker,
  live,
});
bots.onSettled(createResultHandler(database.db, events, logger));
await bots.start();
const announce = createAnnouncer(database.db, bots, logger);
const collaboration = createCollaboration(
  database.db,
  database.channel,
  logger,
  (documentId, userIds, editorId) => {
    void inbox.documentMentions(documentId, userIds, editorId);
    void announce.documentMentions(documentId, userIds, editorId);
  },
);
await collaboration.start();
janitor.start();
const cycleClock = createCycleClock(database.db, events, logger);
cycleClock.start();
const media = config.media ? createMedia(config.media) : null;
const callKeeper = media ? createCallKeeper(database.db, events, media, logger) : null;
callKeeper?.start();

const lifecycle = createLifecycle();
const services = {
  db: database.db,
  collaboration,
  events,
  logger,
  live,
  media,
  callKeeper,
  secureCookies: config.publicUrl.protocol === 'https:',
  storage,
  push: createPush(database.db, logger, { subject: pushSubject(config.publicUrl), desktop }),
  desktop,
  bots,
  announce,
  inbox,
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
};
bots.onInterrupted(createStreamCloser(services));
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
lifecycle.onShutdown(() => janitor.stop());
lifecycle.onShutdown(() => bots.stop());
lifecycle.onShutdown(() => cycleClock.stop());
lifecycle.onShutdown(() => callKeeper?.stop());
lifecycle.onShutdown(() => collaboration.stop());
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
