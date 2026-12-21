const fileScheme = 'opencompany-file:';

export function embeddedSource(source: unknown, origin = location.origin) {
  if (typeof source !== 'string' || source === '') return '';
  const url = URL.parse(source, origin);
  if (!url || url.origin !== origin) return source;
  return `${fileScheme}${url.pathname}${url.search}`;
}
