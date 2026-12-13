import { apiKeys } from '../modules/api-keys/router.ts';
import { bots } from '../modules/bots/router.ts';
import { users } from '../modules/users/router.ts';
import { workspaces } from '../modules/workspaces/router.ts';

export const router = { users, apiKeys, workspaces, bots };

export type Router = typeof router;
