import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  snakeCase,
  primaryKey,
  text,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { channels, messages } from './chat.ts';
import { createdAt, id, timestamptz } from './columns.ts';
import { userRef, users } from './identity.ts';
import { workspaceRef } from './workspaces.ts';

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export type JsonObject = { [key: string]: Json };

export const bots = snakeCase.table(
  'bots',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: workspaceRef(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    description: text().notNull().default(''),
    manifestId: uuid().references((): AnyPgColumn => botManifests.id, { onDelete: 'set null' }),
    webhookUrl: text(),
    webhookSecret: text(),
    apiCallsPerDay: integer(),
    concurrentRuns: integer(),
    voiceMinutesPerDay: integer(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.workspaceId)],
);

export const botManifestStatus = pgEnum('bot_manifest_status', [
  'pending',
  'approved',
  'rejected',
  'superseded',
]);

export const botManifests = snakeCase.table(
  'bot_manifests',
  {
    id: id(),
    botId: uuid()
      .notNull()
      .references((): AnyPgColumn => bots.userId, { onDelete: 'cascade' }),
    version: integer().notNull(),
    hash: text().notNull(),
    manifest: jsonb().$type<JsonObject>().notNull(),
    status: botManifestStatus().notNull(),
    submittedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.botId, table.version)],
);

export const auditLogs = snakeCase.table(
  'audit_logs',
  {
    id: id(),
    workspaceId: workspaceRef(),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    botId: uuid().references(() => users.id, { onDelete: 'set null' }),
    action: text().notNull(),
    target: jsonb().$type<JsonObject>().notNull().default({}),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.workspaceId, table.createdAt),
    index().on(table.botId, table.createdAt),
  ],
);

export const botDeliveryStatus = pgEnum('bot_delivery_status', ['pending', 'leased', 'failed']);

export const botDeliveries = snakeCase.table(
  'bot_deliveries',
  {
    id: id(),
    botId: uuid()
      .notNull()
      .references(() => bots.userId, { onDelete: 'cascade' }),
    type: text().notNull(),
    data: jsonb().$type<JsonObject>().notNull(),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    status: botDeliveryStatus().notNull().default('pending'),
    priority: boolean().notNull().default(false),
    attempts: integer().notNull().default(0),
    availableAt: timestamptz().notNull().defaultNow(),
    leaseHolder: text(),
    leaseExpiresAt: timestamptz(),
    failure: text(),
    runId: uuid().references((): AnyPgColumn => runs.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.botId, table.status, table.availableAt),
    index().on(table.status, table.createdAt),
  ],
);

export const botCursors = snakeCase.table('bot_cursors', {
  botId: uuid()
    .primaryKey()
    .references(() => bots.userId, { onDelete: 'cascade' }),
  seq: bigint({ mode: 'number' }).notNull(),
  leaseHolder: text(),
  leaseExpiresAt: timestamptz(),
  updatedAt: timestamptz().notNull().defaultNow(),
});

export const botConnections = snakeCase.table(
  'bot_connections',
  {
    id: uuid().primaryKey(),
    botId: uuid()
      .notNull()
      .references(() => bots.userId, { onDelete: 'cascade' }),
    types: text().array(),
    expiresAt: timestamptz().notNull(),
  },
  (table) => [index().on(table.botId)],
);

export const botCallStatus = pgEnum('bot_call_status', [
  'pending',
  'deferred',
  'completed',
  'failed',
  'expired',
]);

export const botCalls = snakeCase.table(
  'bot_calls',
  {
    id: id(),
    botId: userRef(),
    workspaceId: workspaceRef(),
    userId: uuid().references(() => users.id, { onDelete: 'set null' }),
    type: text().notNull(),
    tool: text(),
    surface: text(),
    arguments: jsonb().$type<JsonObject>().notNull().default({}),
    context: jsonb().$type<JsonObject>().notNull().default({}),
    status: botCallStatus().notNull().default('pending'),
    result: jsonb().$type<JsonObject>(),
    runId: uuid().references((): AnyPgColumn => runs.id, { onDelete: 'set null' }),
    onceKey: text().unique(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
    completedAt: timestamptz(),
  },
  (table) => [index().on(table.botId, table.createdAt), index().on(table.status, table.expiresAt)],
);

export const runStatus = pgEnum('run_status', [
  'working',
  'waiting',
  'completed',
  'failed',
  'cancelled',
  'stalled',
]);

export const runs = snakeCase.table(
  'runs',
  {
    id: id(),
    botId: userRef(),
    workspaceId: workspaceRef(),
    channelId: uuid()
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    threadId: uuid().references((): AnyPgColumn => messages.id, { onDelete: 'cascade' }),
    title: text(),
    status: runStatus().notNull().default('working'),
    visible: boolean().notNull().default(false),
    detached: boolean().notNull().default(false),
    cancelRequestedAt: timestamptz(),
    requestedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    waitingUntil: timestamptz(),
    usage: jsonb().$type<JsonObject>().notNull().default({}),
    lastActiveAt: timestamptz().notNull().defaultNow(),
    startedAt: createdAt(),
    endedAt: timestamptz(),
  },
  (table) => [
    index().on(table.botId, table.status),
    index().on(table.channelId, table.startedAt),
    index().on(table.status, table.lastActiveAt),
  ],
);

export const runStepStatus = pgEnum('run_step_status', ['running', 'done', 'failed']);

export const runSteps = snakeCase.table(
  'run_steps',
  {
    id: id(),
    runId: uuid()
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    label: text().notNull(),
    status: runStepStatus().notNull().default('running'),
    detail: text(),
    position: integer().notNull(),
    startedAt: createdAt(),
    endedAt: timestamptz(),
  },
  (table) => [index().on(table.runId, table.position)],
);

export const schedules = snakeCase.table(
  'schedules',
  {
    id: id(),
    botId: uuid()
      .notNull()
      .references(() => bots.userId, { onDelete: 'cascade' }),
    name: text().notNull(),
    cron: text(),
    timeZone: text().notNull().default('UTC'),
    payload: jsonb().$type<JsonObject>().notNull().default({}),
    nextRunAt: timestamptz(),
    lastRunAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.nextRunAt), unique().on(table.botId, table.name)],
);

export const botBlocks = snakeCase.table(
  'bot_blocks',
  {
    userId: userRef(),
    botId: uuid()
      .notNull()
      .references(() => bots.userId, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.botId] }), index().on(table.botId)],
);

export const botUsage = snakeCase.table(
  'bot_usage',
  {
    botId: uuid()
      .notNull()
      .references(() => bots.userId, { onDelete: 'cascade' }),
    day: date({ mode: 'string' }).notNull(),
    apiCalls: integer().notNull().default(0),
    events: integer().notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.botId, table.day] })],
);

export const idempotencyKeys = snakeCase.table(
  'idempotency_keys',
  {
    actorId: userRef(),
    key: text().notNull(),
    procedure: text().notNull(),
    inputHash: text().notNull(),
    output: jsonb().$type<Json>(),
    completedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.actorId, table.key] }), index().on(table.createdAt)],
);
