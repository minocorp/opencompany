import { createPrivateKey, sign } from 'node:crypto';
import { connect, constants, type ClientHttp2Session } from 'node:http2';

export type Environment = 'production' | 'development';

type PushType = 'alert' | 'voip';

export type Notification = {
  token: string;
  environment: Environment;
  pushType: PushType;
  priority: 5 | 10;
  expiration: number;
  collapseId: string | undefined;
  payload: string;
};

export type Delivery = { status: number; reason: string | undefined };

export type Apns = {
  send(notification: Notification): Promise<Delivery>;
  close(): void;
};

const appleHosts: Record<Environment, string> = {
  production: 'https://api.push.apple.com',
  development: 'https://api.sandbox.push.apple.com',
};

const tokenLifetime = 40 * 60 * 1000;
const timeout = 10_000;

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

function reasonOf(body: string) {
  try {
    const parsed: unknown = JSON.parse(body);
    return typeof parsed === 'object' && parsed && 'reason' in parsed
      ? String(parsed.reason)
      : undefined;
  } catch {
    return undefined;
  }
}

export function createApns({
  key,
  keyId,
  teamId,
  topic,
  hosts = appleHosts,
}: {
  key: string;
  keyId: string;
  teamId: string;
  topic: string;
  hosts?: Record<Environment, string>;
}): Apns {
  const privateKey = createPrivateKey(key);
  const sessions = new Map<Environment, ClientHttp2Session>();
  let provider: { token: string; issuedAt: number } | undefined;

  function providerToken(now = Date.now()) {
    if (provider && now - provider.issuedAt < tokenLifetime) return provider.token;
    const unsigned = `${encode({ alg: 'ES256', kid: keyId })}.${encode({ iss: teamId, iat: Math.floor(now / 1000) })}`;
    const signature = sign('sha256', Buffer.from(unsigned), {
      key: privateKey,
      dsaEncoding: 'ieee-p1363',
    });
    provider = { token: `${unsigned}.${signature.toString('base64url')}`, issuedAt: now };
    return provider.token;
  }

  function session(environment: Environment) {
    const open = sessions.get(environment);
    if (open && !open.closed && !open.destroyed) return open;
    const created = connect(hosts[environment]);
    const forget = () => {
      if (sessions.get(environment) === created) sessions.delete(environment);
    };
    created.on('error', forget);
    created.on('goaway', forget);
    created.on('close', forget);
    sessions.set(environment, created);
    return created;
  }

  function attempt(notification: Notification) {
    return new Promise<Delivery>((resolve, reject) => {
      const stream = session(notification.environment).request({
        ':method': 'POST',
        ':path': `/3/device/${notification.token}`,
        authorization: `bearer ${providerToken()}`,
        'apns-topic': notification.pushType === 'voip' ? `${topic}.voip` : topic,
        'apns-push-type': notification.pushType,
        'apns-priority': String(notification.priority),
        'apns-expiration': String(notification.expiration),
        ...(notification.collapseId && { 'apns-collapse-id': notification.collapseId }),
        'content-type': 'application/json',
      });
      let status = 0;
      const chunks: Buffer[] = [];
      stream.setTimeout(timeout, () => stream.close(constants.NGHTTP2_CANCEL));
      stream.on('response', (headers) => (status = Number(headers[':status'])));
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('error', reject);
      stream.on('close', () => {
        if (status === 0) reject(new Error('APNs closed the stream without answering'));
        else resolve({ status, reason: reasonOf(Buffer.concat(chunks).toString('utf8')) });
      });
      stream.end(notification.payload);
    });
  }

  return {
    async send(notification) {
      const delivery = await attempt(notification);
      if (delivery.status !== 403 || delivery.reason !== 'ExpiredProviderToken') return delivery;
      provider = undefined;
      return attempt(notification);
    },
    close() {
      for (const open of sessions.values()) open.close();
      sessions.clear();
    },
  };
}
