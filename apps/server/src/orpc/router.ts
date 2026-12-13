import { apiKeys } from '../modules/api-keys/router.ts';
import { bots } from '../modules/bots/router.ts';
import { events } from '../modules/events/router.ts';
import { users } from '../modules/users/router.ts';
import { workspaces } from '../modules/workspaces/router.ts';

export const router = { users, apiKeys, workspaces, bots, events };

export type Router = typeof router;
