import type { Database } from '@opencompany/db';
import type { Collaboration } from './collaboration/collaboration.ts';
import type { EventLog } from './events/log.ts';
import type { Logger } from './lib/logger.ts';
import type { CallKeeper } from './modules/calls/keeper.ts';
import type { Media } from './modules/calls/media.ts';
import type { Live } from './live/live.ts';
import type { BotEvents } from './notifications/bot-events.ts';
import type { Inbox } from './notifications/inbox.ts';
import type { Push } from './notifications/push.ts';
import type { Storage } from './storage/file.ts';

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
  botEvents: BotEvents;
  inbox: Inbox;
  publicUrl: string;
  maxUploadBytes: number;
};
