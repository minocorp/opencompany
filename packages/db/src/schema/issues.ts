import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  primaryKey,
  smallint,
  snakeCase,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { channels } from './chat.ts';
import { createdAt, id, updatedAt } from './columns.ts';
import { users } from './identity.ts';
import { workspaces } from './workspaces.ts';

export const teams = snakeCase.table(
  'teams',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    key: text().notNull(),
    lastIssueNumber: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex().on(table.workspaceId, table.key),
    check('teams_key_check', sql`${table.key} ~ '^[A-Z][A-Z0-9]{0,4}$'`),
  ],
);

export const issueStatusCategory = pgEnum('issue_status_category', [
  'backlog',
  'unstarted',
  'started',
  'completed',
  'canceled',
]);

export const issueStatuses = snakeCase.table(
  'issue_statuses',
  {
    id: id(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    category: issueStatusCategory().notNull(),
    color: text().notNull(),
    position: integer().notNull(),
  },
  (table) => [uniqueIndex().on(table.teamId, table.name)],
);

export const labels = snakeCase.table(
  'labels',
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    color: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex().on(table.workspaceId, table.name)],
);

export const issues = snakeCase.table(
  'issues',
  {
    id: id(),
    teamId: uuid()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    title: text().notNull(),
    description: text().notNull().default(''),
    statusId: uuid()
      .notNull()
      .references(() => issueStatuses.id),
    priority: smallint().notNull().default(0),
    assigneeId: uuid().references(() => users.id, { onDelete: 'set null' }),
    creatorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    parentId: uuid().references((): AnyPgColumn => issues.id, { onDelete: 'set null' }),
    dueDate: date({ mode: 'string' }),
    channelId: uuid()
      .notNull()
      .unique()
      .references(() => channels.id),
    completedAt: timestamp({ withTimezone: true }),
    canceledAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex().on(table.teamId, table.number),
    index().on(table.statusId),
    index().on(table.assigneeId),
    index().on(table.parentId),
    check('issues_priority_check', sql`${table.priority} between 0 and 4`),
  ],
);

export const issueLabels = snakeCase.table(
  'issue_labels',
  {
    issueId: uuid()
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    labelId: uuid()
      .notNull()
      .references(() => labels.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.issueId, table.labelId] }), index().on(table.labelId)],
);

type ActivityValue = string | number | string[] | null;

export const issueActivityField = pgEnum('issue_activity_field', [
  'created',
  'title',
  'status',
  'priority',
  'assignee',
  'labels',
  'due_date',
  'parent',
]);

export const issueActivities = snakeCase.table(
  'issue_activities',
  {
    id: id(),
    issueId: uuid()
      .notNull()
      .references(() => issues.id, { onDelete: 'cascade' }),
    actorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    field: issueActivityField().notNull(),
    from: jsonb().$type<ActivityValue>(),
    to: jsonb().$type<ActivityValue>(),
    createdAt: createdAt(),
  },
  (table) => [index().on(table.issueId, table.id)],
);
