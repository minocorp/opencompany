import { postJson } from './auth.ts';

/** The consent step of an app connecting to /mcp with OAuth. */
type ConnectingApp = { name: string; host: string; verified: boolean };

export type AuthorizationCheck = { redirect: string } | { client: ConnectingApp; write: boolean };

export const authorization = {
  check: (params: Record<string, string>) =>
    postJson<AuthorizationCheck>('/oauth/authorize/check', params),
  decide: (input: { params: Record<string, string>; allow: boolean; write: boolean }) =>
    postJson<{ redirect: string }>('/oauth/authorize', input),
};
