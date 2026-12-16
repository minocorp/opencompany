import { boolean, index, pgEnum, snakeCase, text, unique, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz } from './columns.ts';
import { userRef } from './identity.ts';

/**
 * Apps that connect to /mcp with OAuth. The id is the client_id: the URL of the app's metadata
 * document, or a random id handed out when the app registered itself.
 */
export const oauthClients = snakeCase.table('oauth_clients', {
  id: text().primaryKey(),
  name: text().notNull(),
  redirectUris: text().array().notNull(),
  /** When a metadata document should be fetched again; null for registered apps. */
  refreshAt: timestamptz(),
  createdAt: createdAt(),
});

/** A person's approval of an app. The app acts as that person, read only unless `write`. */
export const oauthConnections = snakeCase.table(
  'oauth_connections',
  {
    id: id(),
    userId: userRef(),
    clientId: text()
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    write: boolean().notNull(),
    lastUsedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [unique().on(table.userId, table.clientId)],
);

export const oauthTokenKind = pgEnum('oauth_token_kind', ['code', 'access', 'refresh']);

/**
 * Codes and tokens of a connection, stored as hashes. A family is everything issued from one
 * code; reusing a spent refresh token revokes its family.
 */
export const oauthTokens = snakeCase.table(
  'oauth_tokens',
  {
    id: id(),
    tokenHash: text().notNull().unique(),
    kind: oauthTokenKind().notNull(),
    connectionId: uuid()
      .notNull()
      .references(() => oauthConnections.id, { onDelete: 'cascade' }),
    family: uuid().notNull(),
    challenge: text(),
    redirectUri: text(),
    usedAt: timestamptz(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index().on(table.connectionId),
    index().on(table.family),
    index().on(table.expiresAt),
  ],
);
