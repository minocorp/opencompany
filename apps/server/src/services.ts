import type { Channel, Database } from '@opencompany/db';
import type { FetchClientDocument } from './auth/client-documents.ts';
import type { IdentityProvider } from './auth/google.ts';
import { createRevocations, type Revocations } from './auth/revocations.ts';
import { createCollaboration, type Collaboration } from './collaboration/collaboration.ts';
import { createBroker } from './events/broker.ts';
import { createEventLog, type EventLog } from './events/log.ts';
import type { Logger } from './lib/logger.ts';
import type { Mailer } from './mail/mailer.ts';
import { createCallKeeper, type CallKeeper } from './modules/calls/keeper.ts';
import type { Media } from './modules/calls/media.ts';
import { createCycleClock } from './modules/cycles/clock.ts';
import { notifyDocumentMentions } from './modules/documents/model.ts';
import { createStreamCloser } from './modules/messages/streams.ts';
import { createResultHandler } from './modules/tools/results.ts';
import { createLive, type Live } from './live/live.ts';
import { createAnnouncer, type Announcer } from './bots/announce.ts';
import { createBotPlatform, type BotPlatform } from './bots/platform.ts';
import { postTo, type EventUrls } from './bots/post.ts';
import type { Post } from './bots/shared.ts';
import { createDesktop, type Desktop } from './notifications/desktop.ts';
import { createInbox, type Inbox } from './notifications/inbox.ts';
import { createPush, type Push, type Send } from './notifications/push.ts';
import type { Storage } from './storage/index.ts';

export type Services = {
  db: Database;
  collaboration: Collaboration;
  events: EventLog;
  logger: Logger;
  live: Live;
  media: Media | null;
  callKeeper: CallKeeper | null;
  secureCookies: boolean;
  storage: Storage;
  push: Push;
  desktop: Desktop;
  bots: BotPlatform;
  announce: Announcer;
  inbox: Inbox;
  revocations: Revocations;
  publicUrl: string;
  maxUploadBytes: number;
  mailer: Mailer | null;
  signUpMode: 'open' | 'invite';
  google: IdentityProvider | null;
  fetchClientDocument: FetchClientDocument;
  botEventUrls: EventUrls;
};

type Built =
  | 'collaboration'
  | 'events'
  | 'live'
  | 'callKeeper'
  | 'push'
  | 'desktop'
  | 'bots'
  | 'announce'
  | 'inbox'
  | 'revocations';

type Dependencies = Omit<Services, Built> & {
  channel: Channel;
  push: { subject: string; send?: Send };
  post?: Post;
};

export async function createServices({ channel, push, post, ...settings }: Dependencies) {
  const { db, logger, media } = settings;
  const broker = createBroker(db, channel, logger);
  await broker.start();
  const live = createLive(db, channel, logger);
  await live.start();
  const desktop = createDesktop(db, channel, logger);
  await desktop.start();
  const revocations = createRevocations(db, channel, logger);
  await revocations.start();
  const events = createEventLog(db, broker);
  const inbox = createInbox(db, events, logger);
  const bots = createBotPlatform({
    db,
    channel,
    logger,
    events,
    broker,
    live,
    post: post ?? postTo(settings.botEventUrls),
  });
  bots.onSettled(createResultHandler(db, events, logger));
  await bots.start();
  const announce = createAnnouncer(db, bots, logger);
  const collaboration = createCollaboration(
    db,
    channel,
    logger,
    revocations,
    (documentId, userIds, editorId) =>
      notifyDocumentMentions({ inbox, announce }, documentId, userIds, editorId),
  );
  await collaboration.start();
  const cycleClock = createCycleClock(db, events, logger);
  const callKeeper = media ? createCallKeeper(db, events, media, logger) : null;
  const services: Services = {
    ...settings,
    collaboration,
    events,
    live,
    callKeeper,
    push: createPush(db, logger, { ...push, desktop }),
    desktop,
    bots,
    announce,
    inbox,
    revocations,
  };
  bots.onInterrupted(createStreamCloser(services));
  return {
    services,
    broker,
    live,
    desktop,
    bots,
    announce,
    inbox,
    revocations,
    collaboration,
    cycleClock,
    callKeeper,
  };
}
