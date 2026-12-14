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
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = Env.parse(env);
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
  };
}
