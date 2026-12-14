import type { RouterClient } from '@orpc/server';
import { apiKeys } from '../modules/api-keys/router.ts';
import { bots } from '../modules/bots/router.ts';
import { channels } from '../modules/channels/router.ts';
import { events } from '../modules/events/router.ts';
import { invitations } from '../modules/invitations/router.ts';
import { members } from '../modules/members/router.ts';
import { mentions } from '../modules/mentions/router.ts';
import { messages } from '../modules/messages/router.ts';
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
  mentions,
  events,
};

export type ApiClient = RouterClient<typeof router>;
