export class AuthError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new AuthError(result.error ?? 'unknown');
  return result;
}

async function post(path: string, body?: unknown) {
  await postJson(`/auth/${path}`, body ?? {});
}

const localPrefix = 'opencompany:';

function forgetLocalData() {
  for (const key of Object.keys(localStorage))
    if (key.startsWith(localPrefix)) localStorage.removeItem(key);
}

export type AuthOptions = { signUp: 'open' | 'invite'; passwordReset: boolean; google: boolean };

export function googleSignInHref({
  redirect,
  intent,
}: {
  redirect?: string | undefined;
  intent?: 'link';
}) {
  const query = new URLSearchParams({
    ...(redirect && { redirect }),
    ...(intent && { intent }),
  }).toString();
  return query ? `/auth/google?${query}` : '/auth/google';
}

export const authOptionsQuery = () => ({
  queryKey: ['auth-options'],
  queryFn: async (): Promise<AuthOptions> => {
    const response = await fetch('/auth/options');
    if (!response.ok) throw new AuthError('unknown');
    return (await response.json()) as AuthOptions;
  },
  staleTime: Infinity,
});

export const auth = {
  signUp: (input: { name: string; email: string; password: string; invitation?: string }) =>
    post('sign-up', input),
  requestPasswordReset: (input: { email: string }) => post('password-reset', input),
  resetPassword: (input: { token: string; password: string }) =>
    post('password-reset/confirm', input),
  signIn: (input: { email: string; password: string }) => post('sign-in', input),
  signOut: async () => {
    await post('sign-out');
    forgetLocalData();
  },
  guest: (input: { name: string }) => post('guest', input),
};
