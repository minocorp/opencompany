// Rules that decide what the app trusts. Kept free of Electron so they can be tested alone.

export type DesktopNotification = { title: string; body: string; url: string; tag: string };

export type DeepLink =
  | { kind: 'open'; path: string }
  | { kind: 'auth'; code: string | null; error: string | null; redirect: string };

/** Turns what someone typed into a server origin, or null if it can't be one. */
export function serverOrigin(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

const pathBase = 'https://opencompany.invalid';

/** A path inside the server, as the URL parser reads it, or null when it would leave the server. */
export function safePath(value: string | null | undefined): string | null {
  if (!value?.startsWith('/')) return null;
  try {
    const url = new URL(value, pathBase);
    return url.origin === pathBase ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

export function isInside(url: string, origin: string | null) {
  if (!origin) return false;
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

/** Links the app hands to the system: web pages and mail. Everything else goes nowhere. */
export function isExternal(url: string) {
  try {
    return ['https:', 'http:', 'mailto:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
}

/**
 * Google refuses sign-in inside embedded browsers, so the app sends Google sign-in to the system
 * browser. Connecting Google to an account already signed in stays in the app.
 * Returns where to go after signing in, or null when the URL is not a Google sign-in.
 */
export function googleSignIn(url: string, origin: string | null): string | null {
  if (!isInside(url, origin)) return null;
  const parsed = new URL(url);
  if (parsed.pathname !== '/auth/google' || parsed.searchParams.get('intent') === 'link')
    return null;
  return safePath(parsed.searchParams.get('redirect')) ?? '/';
}

export function parseDeepLink(value: string): DeepLink | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'opencompany:') return null;
  const params = url.searchParams;
  if (url.hostname === 'open') {
    const path = safePath(params.get('path'));
    return path ? { kind: 'open', path } : null;
  }
  if (url.hostname === 'auth')
    return {
      kind: 'auth',
      code: params.get('code'),
      error: params.get('error'),
      redirect: safePath(params.get('redirect')) ?? '/',
    };
  return null;
}

export function deepLinkIn(argv: string[]) {
  return argv.find((arg) => arg.startsWith('opencompany://')) ?? null;
}

const limits = { title: 200, body: 1000, url: 2000, tag: 200 };

/** Checks a notification from the page before it reaches the system. */
export function notification(value: unknown): DesktopNotification | null {
  if (typeof value !== 'object' || value === null) return null;
  const fields = value as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const [key, limit] of Object.entries(limits)) {
    const field = fields[key];
    if (typeof field !== 'string') return null;
    result[key] = field.slice(0, limit);
  }
  const url = safePath(result.url);
  return url ? { title: result.title!, body: result.body!, tag: result.tag!, url } : null;
}

/** What the server's `/auth/options` answers, so the app knows it found opencompany. */
export function isOpencompany(options: unknown) {
  if (typeof options !== 'object' || options === null) return false;
  const { signUp, google } = options as Record<string, unknown>;
  return (signUp === 'open' || signUp === 'invite') && typeof google === 'boolean';
}
