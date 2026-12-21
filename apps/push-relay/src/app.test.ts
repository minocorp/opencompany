import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { pino } from 'pino';
import { describe, expect, it } from 'vite-plus/test';
import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import type { Apns, Delivery, Notification } from './apns.ts';
import { createRelay, maxPayloadSize } from './app.ts';

const origin = 'https://push.example.com';
const deviceToken = 'ab'.repeat(32);

function setup(answer: (notification: Notification) => Delivery | Promise<Delivery>) {
  const sent: Notification[] = [];
  const apns: Apns = {
    send: async (notification) => {
      sent.push(notification);
      return answer(notification);
    },
    close: () => {},
  };
  const relay = createRelay({
    origin,
    secret: randomBytes(32),
    apns,
    logger: pino({ level: 'silent' }),
  });
  return { relay, sent };
}

function device() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { ecdh, auth: randomBytes(16) };
}

function decrypt(body: Buffer, { ecdh, auth }: ReturnType<typeof device>) {
  const salt = body.subarray(0, 16);
  const idLength = body[20]!;
  const serverKey = body.subarray(21, 21 + idLength);
  const record = body.subarray(21 + idLength);
  const shared = ecdh.computeSecret(serverKey);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), serverKey]);
  const ikm = Buffer.from(hkdfSync('sha256', shared, auth, info, 32));
  const key = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: aes128gcm\0', 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, 'Content-Encoding: nonce\0', 12));
  const decipher = createDecipheriv('aes-128-gcm', key, nonce);
  decipher.setAuthTag(record.subarray(record.length - 16));
  const padded = Buffer.concat([
    decipher.update(record.subarray(0, record.length - 16)),
    decipher.final(),
  ]);
  return padded.subarray(0, padded.lastIndexOf(2)).toString('utf8');
}

async function subscribe(
  relay: ReturnType<typeof setup>['relay'],
  serverKey: string,
  environment = 'production',
  pushType?: 'alert' | 'voip',
) {
  const response = await relay.request('/v1/subscriptions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      deviceToken: deviceToken.toUpperCase(),
      environment,
      serverKey,
      ...(pushType && { pushType }),
    }),
  });
  expect(response.status).toBe(201);
  return ((await response.json()) as { endpoint: string }).endpoint;
}

async function push(
  relay: ReturnType<typeof setup>['relay'],
  endpoint: string,
  phone: ReturnType<typeof device>,
  vapid: { publicKey: string; privateKey: string },
  payload: string,
  options: { TTL?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string } = {},
) {
  const details = generateRequestDetails(
    {
      endpoint,
      keys: {
        p256dh: phone.ecdh.getPublicKey().toString('base64url'),
        auth: phone.auth.toString('base64url'),
      },
    },
    payload,
    {
      vapidDetails: { subject: 'mailto:ops@example.com', ...vapid },
      TTL: options.TTL ?? 86_400,
      urgency: options.urgency ?? 'high',
      ...(options.topic && { topic: options.topic }),
    },
  );
  return relay.request(new URL(details.endpoint).pathname, {
    method: details.method,
    headers: details.headers as Record<string, string>,
    body: details.body,
  });
}

describe('push relay', () => {
  it('forwards a server’s web push to APNs without reading it', async () => {
    const { relay, sent } = setup(() => ({ status: 200, reason: undefined }));
    const vapid = generateVAPIDKeys();
    const phone = device();
    const endpoint = await subscribe(relay, vapid.publicKey);
    expect(endpoint.startsWith(`${origin}/v1/push/`)).toBe(true);
    expect(endpoint).not.toContain(deviceToken);

    const notification = JSON.stringify({ title: '#desk', body: 'Mina: ship it', url: '/acme' });
    const response = await push(relay, endpoint, phone, vapid, notification);
    expect(response.status).toBe(201);
    expect(sent).toHaveLength(1);
    const [forwarded] = sent;
    expect(forwarded).toMatchObject({
      token: deviceToken,
      environment: 'production',
      pushType: 'alert',
      priority: 10,
      collapseId: undefined,
    });
    expect(forwarded!.expiration).toBeGreaterThan(Date.now() / 1000);
    const payload = JSON.parse(forwarded!.payload) as {
      aps: Record<string, unknown>;
      m: string;
    };
    expect(payload.aps).toMatchObject({ 'mutable-content': 1 });
    expect(JSON.stringify(payload.aps)).not.toContain('ship it');
    expect(decrypt(Buffer.from(payload.m, 'base64url'), phone)).toBe(notification);
  });

  it('maps urgency, time to live and topic', async () => {
    const { relay, sent } = setup(() => ({ status: 200, reason: undefined }));
    const vapid = generateVAPIDKeys();
    const endpoint = await subscribe(relay, vapid.publicKey, 'development');
    await push(relay, endpoint, device(), vapid, 'quiet', {
      TTL: 0,
      urgency: 'low',
      topic: 'channel-1',
    });
    expect(sent[0]).toMatchObject({
      environment: 'development',
      priority: 5,
      expiration: 0,
      collapseId: 'channel-1',
    });
  });

  it('rings an app through VoIP push with nothing but the message', async () => {
    const { relay, sent } = setup(() => ({ status: 200, reason: undefined }));
    const vapid = generateVAPIDKeys();
    const phone = device();
    const endpoint = await subscribe(relay, vapid.publicKey, 'production', 'voip');
    const ring = JSON.stringify({ title: 'Mina', body: 'Incoming call' });
    const response = await push(relay, endpoint, phone, vapid, ring, {
      TTL: 30,
      urgency: 'low',
      topic: 'call-1',
    });
    expect(response.status).toBe(201);
    const [forwarded] = sent;
    expect(forwarded).toMatchObject({ pushType: 'voip', priority: 10, collapseId: undefined });
    const payload = JSON.parse(forwarded!.payload) as Record<string, string>;
    expect(Object.keys(payload)).toEqual(['m']);
    expect(decrypt(Buffer.from(payload.m!, 'base64url'), phone)).toBe(ring);
  });

  it('only takes pushes from the server the endpoint was made for', async () => {
    const { relay, sent } = setup(() => ({ status: 200, reason: undefined }));
    const endpoint = await subscribe(relay, generateVAPIDKeys().publicKey);
    const response = await push(relay, endpoint, device(), generateVAPIDKeys(), 'spam');
    expect(response.status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it('needs a valid VAPID signature for this relay', async () => {
    const { relay } = setup(() => ({ status: 200, reason: undefined }));
    const vapid = generateVAPIDKeys();
    const endpoint = await subscribe(relay, vapid.publicKey);
    const path = new URL(endpoint).pathname;
    const unsigned = await relay.request(path, {
      method: 'POST',
      headers: { 'content-encoding': 'aes128gcm' },
      body: 'x',
    });
    expect(unsigned.status).toBe(401);

    const other = setup(() => ({ status: 200, reason: undefined }));
    const elsewhere = await subscribe(other.relay, vapid.publicKey);
    const forged = await push(relay, elsewhere, device(), vapid, 'hello');
    expect(forged.status).toBe(404);
  });

  it('turns down expired tokens', async () => {
    const vapid = generateVAPIDKeys();
    const sent: Notification[] = [];
    const relay = createRelay({
      origin,
      secret: randomBytes(32),
      apns: { send: async (n) => (sent.push(n), { status: 200, reason: undefined }), close() {} },
      logger: pino({ level: 'silent' }),
      now: () => Date.now() + 3 * 24 * 60 * 60 * 1000,
    });
    const endpoint = await subscribe(relay, vapid.publicKey);
    expect((await push(relay, endpoint, device(), vapid, 'late')).status).toBe(401);
    expect(sent).toHaveLength(0);
  });

  it('refuses payloads APNs could not carry', async () => {
    const { relay } = setup(() => ({ status: 200, reason: undefined }));
    const vapid = generateVAPIDKeys();
    const endpoint = await subscribe(relay, vapid.publicKey);
    const response = await push(relay, endpoint, device(), vapid, 'x'.repeat(maxPayloadSize));
    expect(response.status).toBe(413);
  });

  it('tells the server when a device is gone, busy or unreachable', async () => {
    const vapid = generateVAPIDKeys();
    const answers: (Delivery | Error)[] = [
      { status: 410, reason: 'Unregistered' },
      { status: 400, reason: 'BadDeviceToken' },
      { status: 429, reason: 'TooManyRequests' },
      { status: 500, reason: 'InternalServerError' },
      new Error('offline'),
    ];
    const { relay } = setup(() => {
      const answer = answers.shift()!;
      if (answer instanceof Error) throw answer;
      return answer;
    });
    const endpoint = await subscribe(relay, vapid.publicKey);
    const statuses = [];
    for (let index = 0; index < 5; index++)
      statuses.push((await push(relay, endpoint, device(), vapid, 'hi')).status);
    expect(statuses).toEqual([410, 410, 429, 502, 502]);
  });

  it('checks what it is asked to subscribe', async () => {
    const { relay } = setup(() => ({ status: 200, reason: undefined }));
    const response = await relay.request('/v1/subscriptions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceToken: 'nope', environment: 'production', serverKey: 'AA' }),
    });
    expect(response.status).toBe(400);
    const unknownType = await relay.request('/v1/subscriptions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        deviceToken,
        environment: 'production',
        serverKey: generateVAPIDKeys().publicKey,
        pushType: 'background',
      }),
    });
    expect(unknownType.status).toBe(400);
  });
});
