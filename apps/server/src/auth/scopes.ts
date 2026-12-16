import type { Scope } from '../modules/bots/manifest.ts';

type Area = { kind: 'open' } | { kind: 'humans' } | { kind: 'scoped'; read: Scope; write: Scope };

const scoped = (area: string): Area => ({
  kind: 'scoped',
  read: `${area}:read` as Scope,
  write: `${area}:write` as Scope,
});

const areas: Record<string, Area> = {
  users: { kind: 'scoped', read: 'members:read', write: 'members:read' },
  members: { kind: 'scoped', read: 'members:read', write: 'members:read' },
  account: { kind: 'open' },
  apiKeys: { kind: 'humans' },
  connections: { kind: 'humans' },
  workspaces: { kind: 'open' },
  invitations: { kind: 'humans' },
  bots: { kind: 'open' },
  tools: { kind: 'open' },
  runs: { kind: 'open' },
  schedules: { kind: 'open' },
  channels: scoped('channels'),
  categories: { kind: 'open' },
  favorites: { kind: 'open' },
  messages: scoped('messages'),
  ephemerals: scoped('messages'),
  reactions: scoped('messages'),
  mentions: scoped('messages'),
  inbox: { kind: 'open' },
  notifications: { kind: 'open' },
  webhooks: { kind: 'humans' },
  files: scoped('files'),
  search: { kind: 'scoped', read: 'search', write: 'search' },
  teams: scoped('issues'),
  issues: scoped('issues'),
  labels: scoped('issues'),
  cycles: scoped('issues'),
  projects: scoped('projects'),
  projectUpdates: scoped('projects'),
  calls: { kind: 'scoped', read: 'calls:join', write: 'calls:join' },
  callLinks: { kind: 'humans' },
  documents: scoped('documents'),
  events: { kind: 'scoped', read: 'events:read', write: 'events:read' },
};

const procedures: Record<string, Requirement> = {
  'channels.typing': { kind: 'scope', scope: 'messages:write' },
  'channels.join': { kind: 'scope', scope: 'messages:write' },
  'channels.leave': { kind: 'scope', scope: 'messages:write' },
  'channels.markRead': { kind: 'scope', scope: 'messages:read' },
  'channels.markUnread': { kind: 'scope', scope: 'messages:read' },
  'channels.setMuted': { kind: 'open' },
  'channels.setHidden': { kind: 'open' },
  'channels.move': { kind: 'open' },
  'channels.openDirect': { kind: 'scope', scope: 'messages:write' },
  'users.updateProfile': { kind: 'humans' },
  'users.setAvatar': { kind: 'humans' },
  'users.removeAvatar': { kind: 'humans' },
};

export type Requirement = { kind: 'open' } | { kind: 'humans' } | { kind: 'scope'; scope: Scope };

export function requirementOf(path: readonly string[], method: string | undefined): Requirement {
  const exact = procedures[path.join('.')];
  if (exact) return exact;
  const area = areas[path[0] ?? ''] ?? { kind: 'humans' };
  if (area.kind !== 'scoped') return area;
  return { kind: 'scope', scope: isRead(method) ? area.read : area.write };
}

export function isRead(method: string | undefined) {
  return method === undefined || method === 'GET';
}

const accessAreas = new Set([
  'account',
  'apiKeys',
  'connections',
  'invitations',
  'webhooks',
  'callLinks',
]);

const accessProcedures = new Set(['bots.update', 'bots.regenerateSecret']);

/**
 * An app connected with OAuth may do what its person can, or only read, but never manage how
 * people, bots and other apps get in: sign-in, keys, connections, invitations, incoming webhooks,
 * guest links, and where a bot's events go. Disconnecting an app must not leave behind a key,
 * password or link it set.
 */
export function connectionMay(path: readonly string[], method: string | undefined, write: boolean) {
  const managesAccess =
    accessAreas.has(path[0] ?? '') ||
    (path[0] === 'bots' && path[1] === 'keys') ||
    accessProcedures.has(path.join('.'));
  return !managesAccess && (write || method === 'GET');
}
