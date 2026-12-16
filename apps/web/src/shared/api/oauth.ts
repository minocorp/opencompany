import { AuthError } from './auth.ts';

/** The consent step of an app connecting to /mcp with OAuth. */
type ConnectingApp = { name: string; host: string; verified: boolean };

export type AuthorizationCheck = { redirect: string } | { client: ConnectingApp; write: boolean };

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new AuthError(result.error ?? 'unknown');
  return result;
}

export const authorization = {
  check: (params: Record<string, string>) =>
    post<AuthorizationCheck>('/oauth/authorize/check', params),
  decide: (input: { params: Record<string, string>; allow: boolean; write: boolean }) =>
    post<{ redirect: string }>('/oauth/authorize', input),
};
