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

export const auth = {
  signUp: (input: { name: string; email: string; password: string }) => post('sign-up', input),
  signIn: (input: { email: string; password: string }) => post('sign-in', input),
  signOut: () => post('sign-out'),
  guest: (input: { name: string }) => post('guest', input),
};
