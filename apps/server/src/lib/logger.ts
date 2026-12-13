import { pino, type Logger } from 'pino';

export type { Logger };

export function createLogger(level: string, pretty: boolean): Logger {
  return pretty ? pino({ level, transport: { target: 'pino-pretty' } }) : pino({ level });
}
