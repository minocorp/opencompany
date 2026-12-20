import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';

const Header = z.object({ alg: z.literal('ES256') });
const Claims = z.object({ aud: z.string(), exp: z.number().int() });

const day = 24 * 60 * 60;
const skew = 60;

export function parseVapid(authorization: string | undefined) {
  const match = /^vapid\s+(.+)$/i.exec(authorization ?? '');
  if (!match) return null;
  const params = new Map(
    match[1]!.split(',').map((part) => {
      const [name = '', ...value] = part.trim().split('=');
      return [name.toLowerCase(), value.join('=')] as const;
    }),
  );
  const token = params.get('t');
  const key = params.get('k');
  return token && key ? { token, key: Buffer.from(key, 'base64url') } : null;
}

function decode<Schema extends z.ZodType>(part: string, schema: Schema) {
  try {
    const parsed = schema.safeParse(JSON.parse(Buffer.from(part, 'base64url').toString('utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function publicKeyOf(raw: Buffer) {
  if (raw.length !== 65 || raw[0] !== 4) return null;
  try {
    return createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: raw.subarray(1, 33).toString('base64url'),
        y: raw.subarray(33).toString('base64url'),
      },
      format: 'jwk',
    });
  } catch {
    return null;
  }
}

export function verifyVapid(
  vapid: { token: string; key: Buffer },
  audience: string,
  now = Math.floor(Date.now() / 1000),
) {
  const [header, claims, signature, ...rest] = vapid.token.split('.');
  if (!header || !claims || !signature || rest.length > 0) return false;
  if (!decode(header, Header)) return false;
  const payload = decode(claims, Claims);
  if (!payload || payload.aud !== audience) return false;
  if (payload.exp <= now - skew || payload.exp > now + day + skew) return false;
  const key = publicKeyOf(vapid.key);
  if (!key) return false;
  return verify(
    'sha256',
    Buffer.from(`${header}.${claims}`),
    { key, dsaEncoding: 'ieee-p1363' },
    Buffer.from(signature, 'base64url'),
  );
}
