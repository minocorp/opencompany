import { z } from 'zod';

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  PUBLIC_URL: z.url(),
  RELAY_SECRET: z.base64url().refine((value) => Buffer.from(value, 'base64url').length === 32, {
    message: 'RELAY_SECRET must be 32 bytes, base64url encoded',
  }),
  APNS_KEY: z.string().includes('PRIVATE KEY'),
  APNS_KEY_ID: z.string().length(10),
  APNS_TEAM_ID: z.string().length(10),
  APNS_TOPIC: z.string().min(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = Env.parse(
    Object.fromEntries(Object.entries(env).filter(([, value]) => value !== '')),
  );
  return {
    port: parsed.PORT,
    origin: new URL(parsed.PUBLIC_URL).origin,
    secret: Buffer.from(parsed.RELAY_SECRET, 'base64url'),
    apns: {
      key: parsed.APNS_KEY.replaceAll(String.raw`\n`, '\n'),
      keyId: parsed.APNS_KEY_ID,
      teamId: parsed.APNS_TEAM_ID,
      topic: parsed.APNS_TOPIC,
    },
    logLevel: parsed.LOG_LEVEL,
  };
}
