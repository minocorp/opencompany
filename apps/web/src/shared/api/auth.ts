export class AuthError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

async function post(path: string, body?: unknown) {
  const response = await fetch(`/auth/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  if (response.ok) return;
  const { error } = (await response.json().catch(() => ({}))) as { error?: string };
  throw new AuthError(error ?? 'unknown');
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
  signOut: () => post('sign-out'),
  guest: (input: { name: string }) => post('guest', input),
};
