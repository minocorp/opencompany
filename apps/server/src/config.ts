import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  PUBLIC_URL: z.url().default('http://localhost:3000'),
  DATABASE_URL: z.url(),
  WEB_ROOT: z.string().min(1).optional(),
  STORAGE_DIR: z.string().min(1).default('data/files'),
  S3_BUCKET: z.string().min(1).optional(),
  S3_ENDPOINT: z.url().optional(),
  S3_FORCE_PATH_STYLE: z.stringbool().default(false),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().max(1024).default(50),
  LIVEKIT_URL: z.url().optional(),
  LIVEKIT_API_KEY: z.string().min(1).optional(),
  LIVEKIT_API_SECRET: z.string().min(32).optional(),
  SMTP_URL: z.url().optional(),
  MAIL_FROM: z.string().min(3).optional(),
  SIGN_UP: z.enum(['open', 'invite']).default('open'),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  BOT_EVENT_URLS: z.enum(['public', 'any']).default('public'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  // An empty value, as `.env.example` leaves them, means the variable is not set.
  const parsed = Env.parse(
    Object.fromEntries(Object.entries(env).filter(([, value]) => value !== '')),
  );
  return {
    production: parsed.NODE_ENV === 'production',
    port: parsed.PORT,
    publicUrl: new URL(parsed.PUBLIC_URL),
    databaseUrl: parsed.DATABASE_URL,
    logLevel: parsed.LOG_LEVEL,
    webRoot: parsed.WEB_ROOT,
    storage: parsed.S3_BUCKET
      ? {
          kind: 's3' as const,
          bucket: parsed.S3_BUCKET,
          endpoint: parsed.S3_ENDPOINT,
          forcePathStyle: parsed.S3_FORCE_PATH_STYLE,
        }
      : { kind: 'disk' as const, directory: parsed.STORAGE_DIR },
    maxUploadBytes: parsed.MAX_UPLOAD_MB * 1024 * 1024,
    signUpMode: parsed.SIGN_UP,
    botEventUrls: parsed.BOT_EVENT_URLS,
    google:
      parsed.GOOGLE_CLIENT_ID && parsed.GOOGLE_CLIENT_SECRET
        ? { clientId: parsed.GOOGLE_CLIENT_ID, clientSecret: parsed.GOOGLE_CLIENT_SECRET }
        : null,
    mail: parsed.SMTP_URL
      ? {
          url: parsed.SMTP_URL,
          from: parsed.MAIL_FROM ?? `opencompany <no-reply@${new URL(parsed.PUBLIC_URL).hostname}>`,
        }
      : null,
    media:
      parsed.LIVEKIT_URL && parsed.LIVEKIT_API_KEY && parsed.LIVEKIT_API_SECRET
        ? {
            url: parsed.LIVEKIT_URL,
            apiKey: parsed.LIVEKIT_API_KEY,
            apiSecret: parsed.LIVEKIT_API_SECRET,
          }
        : null,
  };
}
