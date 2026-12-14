export type AppPolicy = {
  connectDomains: string[];
  resourceDomains: string[];
  frameDomains: string[];
};

const sources = (domains: string[], fallback: string) =>
  domains.length > 0 ? domains.join(' ') : fallback;

function policyOf({ connectDomains, resourceDomains, frameDomains }: AppPolicy) {
  const assets = resourceDomains.join(' ');
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' ${assets}`,
    `style-src 'unsafe-inline' ${assets}`,
    `img-src data: blob: ${assets}`,
    `font-src data: ${assets}`,
    `media-src data: blob: ${assets}`,
    `connect-src ${sources(connectDomains, "'none'")}`,
    `frame-src ${sources(frameDomains, "'none'")}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

const escapeAttribute = (value: string) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

const doctype = /^\s*<!doctype[^>]*>/i;

export function appDocument(html: string, policy: AppPolicy) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(policyOf(policy))}">`;
  return `<!doctype html>${meta}${html.replace(doctype, '')}`;
}
