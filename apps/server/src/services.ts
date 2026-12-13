import type { Database } from '@opencompany/db';
import type { Logger } from './lib/logger.ts';

export type Services = {
  db: Database;
  logger: Logger;
  secureCookies: boolean;
};
