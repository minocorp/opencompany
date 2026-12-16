import type { RouterClient } from '@orpc/server';
import { account } from '../modules/account/router.ts';
import { apiKeys } from '../modules/api-keys/router.ts';
import { bots } from '../modules/bots/router.ts';
import { schedules } from '../modules/schedules/router.ts';
import { callLinks, calls } from '../modules/calls/router.ts';
import { categories } from '../modules/channels/categories.ts';
import { connections } from '../modules/connections/router.ts';
import { channels } from '../modules/channels/router.ts';
import { tools } from '../modules/tools/router.ts';
import { runs } from '../modules/runs/router.ts';
import { cycles } from '../modules/cycles/router.ts';
import { inbox } from '../modules/inbox/router.ts';
import { ephemerals } from '../modules/ephemerals/router.ts';
import { webhooks } from '../modules/webhooks/router.ts';
import { documents } from '../modules/documents/router.ts';
import { events } from '../modules/events/router.ts';
import { favorites } from '../modules/favorites/router.ts';
import { files } from '../modules/files/router.ts';
import { invitations } from '../modules/invitations/router.ts';
import { issues } from '../modules/issues/router.ts';
import { labels } from '../modules/labels/router.ts';
import { members } from '../modules/members/router.ts';
import { mentions } from '../modules/mentions/router.ts';
import { messages } from '../modules/messages/router.ts';
import { notifications } from '../modules/notifications/router.ts';
import { projects, projectUpdates } from '../modules/projects/router.ts';
import { reactions } from '../modules/reactions/router.ts';
import { search } from '../modules/search/router.ts';
import { teams } from '../modules/teams/router.ts';
import { users } from '../modules/users/router.ts';
import { workspaces } from '../modules/workspaces/router.ts';

export const router = {
  users,
  account,
  apiKeys,
  connections,
  workspaces,
  members,
  invitations,
  bots,
  schedules,
  channels,
  categories,
  favorites,
  messages,
  ephemerals,
  inbox,
  tools,
  runs,
  webhooks,
  files,
  reactions,
  mentions,
  search,
  teams,
  issues,
  labels,
  cycles,
  projects,
  projectUpdates,
  calls,
  callLinks,
  documents,
  notifications,
  events,
};

export type ApiClient<CallContext extends object = Record<never, never>> = RouterClient<
  typeof router,
  CallContext
>;
