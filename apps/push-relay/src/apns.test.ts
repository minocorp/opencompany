import { generateKeyPairSync, verify } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type ServerHttp2Stream } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { createApns, type Apns } from './apns.ts';

type Received = { headers: IncomingHttpHeaders; body: string };

describe('APNs client', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const received: Received[] = [];
  const answers: { status: number; body?: object }[] = [];
  const server = createServer();
  let apns: Apns;

  beforeAll(async () => {
    server.on('stream', (stream: ServerHttp2Stream, headers: IncomingHttpHeaders) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => {
        received.push({ headers, body: Buffer.concat(chunks).toString('utf8') });
        const answer = answers.shift() ?? { status: 200 };
        stream.respond({ ':status': answer.status, 'content-type': 'application/json' });
        stream.end(answer.body ? JSON.stringify(answer.body) : undefined);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    apns = createApns({
      key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      keyId: 'ABCDE12345',
      teamId: 'TEAM123456',
      topic: 'ai.minocorp.opencompany',
      hosts: { production: host, development: host },
    });
  });

  afterAll(async () => {
    apns.close();
    await new Promise((resolve) => server.close(resolve));
  });

  const notification = {
    token: 'cd'.repeat(32),
    environment: 'production' as const,
    pushType: 'alert' as const,
    priority: 10 as const,
    expiration: 1_700_000_000,
    collapseId: 'thread',
    payload: '{"aps":{}}',
  };

  it('signs a provider token and sends the notification', async () => {
    expect(await apns.send(notification)).toEqual({ status: 200, reason: undefined });
    const [{ headers, body }] = received.splice(0) as [Received];
    expect(headers[':path']).toBe(`/3/device/${notification.token}`);
    expect(headers).toMatchObject({
      'apns-topic': 'ai.minocorp.opencompany',
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': '1700000000',
      'apns-collapse-id': 'thread',
    });
    expect(body).toBe(notification.payload);

    const [scheme, token] = String(headers.authorization).split(' ');
    expect(scheme).toBe('bearer');
    const [header, claims, signature] = token!.split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'ES256',
      kid: 'ABCDE12345',
    });
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({
      iss: 'TEAM123456',
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${header}.${claims}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true);
  });

  it('sends VoIP pushes to the VoIP topic', async () => {
    await apns.send({ ...notification, pushType: 'voip', collapseId: undefined });
    const [{ headers }] = received.splice(0) as [Received];
    expect(headers).toMatchObject({
      'apns-topic': 'ai.minocorp.opencompany.voip',
      'apns-push-type': 'voip',
    });
  });

  it('reports why APNs refused', async () => {
    answers.push({ status: 410, body: { reason: 'Unregistered' } });
    expect(await apns.send(notification)).toEqual({ status: 410, reason: 'Unregistered' });
    received.splice(0);
  });

  it('makes a new provider token when APNs says it expired', async () => {
    answers.push({ status: 403, body: { reason: 'ExpiredProviderToken' } });
    expect(await apns.send({ ...notification, collapseId: undefined })).toEqual({
      status: 200,
      reason: undefined,
    });
    const [first, second] = received.splice(0) as [Received, Received];
    expect(first.headers['apns-collapse-id']).toBeUndefined();
    expect(second.headers.authorization).not.toBe(first.headers.authorization);
  });
});
