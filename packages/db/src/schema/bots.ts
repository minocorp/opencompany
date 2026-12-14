import {
  index,
  integer,
  jsonb,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id } from './columns.ts';
import { users } from './identity.ts';
import { workspaces } from './workspaces.ts';

export const bots = snakeCase.table(
  'bots',
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    description: text().notNull().default(''),
    eventUrl: text(),
    eventSecret: text(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.workspaceId)],
);

export type CommandOptionType = 'string' | 'number' | 'boolean' | 'user' | 'channel' | 'issue';

export type CommandOption = {
  name: string;
  description: string;
  type: CommandOptionType;
  required: boolean;
  choices: { name: string; value: string }[];
};

export const botCommands = snakeCase.table(
  'bot_commands',
  {
    id: id(),
    botId: uuid()
      .notNull()
      .references(() => bots.userId, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text().notNull().default(''),
    options: jsonb().$type<CommandOption[]>().notNull().default([]),
    position: integer().notNull(),
  },
  (table) => [uniqueIndex().on(table.botId, table.name)],
);

export const botDeliveries = snakeCase.table(
  'bot_deliveries',
  {
    id: id(),
    botId: uuid()
      .notNull()
      .references(() => bots.userId, { onDelete: 'cascade' }),
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    attempts: integer().notNull().default(0),
    nextAttemptAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.nextAttemptAt)],
);
