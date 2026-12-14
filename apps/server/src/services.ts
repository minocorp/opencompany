import type { Database } from '@opencompany/db';
import type { EventLog } from './events/log.ts';
import type { Logger } from './lib/logger.ts';
import type { Live } from './live/live.ts';
import type { Push } from './notifications/push.ts';
import type { Storage } from './storage/file.ts';

export type Services = {
  db: Database;
  events: EventLog;
  logger: Logger;
  live: Live;
  secureCookies: boolean;
  storage: Storage;
  push: Push;
  maxUploadBytes: number;
};
