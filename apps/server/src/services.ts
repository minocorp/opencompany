import type { Database } from '@opencompany/db';
import type { EventLog } from './events/log.ts';
import type { Logger } from './lib/logger.ts';

export type Services = {
  db: Database;
  events: EventLog;
  logger: Logger;
  secureCookies: boolean;
};
