const base = 'https://redirect.invalid';

function pathOnSite(target: string) {
  try {
    const url = new URL(target, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : undefined;
  } catch {
    return undefined;
  }
}

export function safeRedirect(target: string | undefined) {
  const path = target?.startsWith('/') ? pathOnSite(target) : undefined;
  return path && !path.startsWith('//') && !path.startsWith('/\\') ? path : '/';
}
