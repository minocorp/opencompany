import type { RouterClient } from '@orpc/server';
import { apiKeys } from '../modules/api-keys/router.ts';
import { bots } from '../modules/bots/router.ts';
import { channels } from '../modules/channels/router.ts';
import { documents } from '../modules/documents/router.ts';
import { events } from '../modules/events/router.ts';
import { files } from '../modules/files/router.ts';
import { invitations } from '../modules/invitations/router.ts';
import { issues } from '../modules/issues/router.ts';
import { labels } from '../modules/labels/router.ts';
import { members } from '../modules/members/router.ts';
import { mentions } from '../modules/mentions/router.ts';
import { messages } from '../modules/messages/router.ts';
import { notifications } from '../modules/notifications/router.ts';
import { reactions } from '../modules/reactions/router.ts';
import { search } from '../modules/search/router.ts';
import { teams } from '../modules/teams/router.ts';
import { users } from '../modules/users/router.ts';
import { workspaces } from '../modules/workspaces/router.ts';

export const router = {
  users,
  apiKeys,
  workspaces,
  members,
  invitations,
  bots,
  channels,
  messages,
  files,
  reactions,
  mentions,
  search,
  teams,
  issues,
  labels,
  documents,
  notifications,
  events,
};

export type ApiClient = RouterClient<typeof router>;
