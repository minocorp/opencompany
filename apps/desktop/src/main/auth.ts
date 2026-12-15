import { createHash, randomBytes } from 'node:crypto';
import { net, session, shell } from 'electron';
import { store } from './store.ts';
import { mainWindow, reveal, showServer } from './window.ts';

/**
 * Google sign-in in the system browser (RFC 8252). The server sends the browser back with a code
 * that only this app can redeem, because only it knows the verifier (RFC 7636).
 */
let pending: { verifier: string; origin: string } | null = null;

export function startGoogleSignIn(redirect: string) {
  const origin = store.server();
  if (!origin) return;
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  pending = { verifier, origin };
  const url = new URL('/auth/google', origin);
  url.search = new URLSearchParams({ client: 'desktop', challenge, redirect }).toString();
  void shell.openExternal(url.href);
}

/** Trades the code for a session in the app's own cookie store, whatever the page is doing. */
function redeem(origin: string, code: string, verifier: string) {
  return new Promise<number>((resolve) => {
    const request = net.request({
      method: 'POST',
      url: new URL('/auth/desktop', origin).href,
      session: session.defaultSession,
      useSessionCookies: true,
    });
    // The server accepts writes only from its own origin, as the page would send.
    request.setHeader('Origin', origin);
    request.setHeader('Content-Type', 'application/json');
    // The status is all that matters: a 204 may never signal the end of its empty body.
    request.on('response', (response) => {
      resolve(response.statusCode);
      response.on('data', () => {});
    });
    request.on('error', () => resolve(0));
    request.end(JSON.stringify({ code, verifier }));
  });
}

function signInPage(origin: string, redirect: string, error: string) {
  const url = new URL('/sign-in', origin);
  if (redirect !== '/') url.searchParams.set('redirect', redirect);
  url.searchParams.set('error', error);
  return url.href;
}

export async function finishGoogleSignIn(result: {
  code: string | null;
  error: string | null;
  redirect: string;
}) {
  const window = mainWindow();
  const origin = store.server();
  const flow = pending;
  pending = null;
  reveal();
  if (!window || !origin) return;
  const { code, error, redirect } = result;
  // Neither code nor error: the person went back from Google's page.
  if (!code && !error) return;
  // A code this app did not ask for, or one for another server, is refused like a failure.
  if (!code || !flow || flow.origin !== origin)
    return void window.loadURL(signInPage(origin, redirect, error ?? 'google_failed'));

  const status = await redeem(origin, code, flow.verifier);
  if (status === 204) return showServer(redirect);
  void window.loadURL(signInPage(origin, redirect, 'google_failed'));
}
