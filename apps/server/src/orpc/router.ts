import { apiKeys } from '../modules/api-keys/router.ts';
import { users } from '../modules/users/router.ts';
import { workspaces } from '../modules/workspaces/router.ts';

export const router = { users, apiKeys, workspaces };

export type Router = typeof router;
