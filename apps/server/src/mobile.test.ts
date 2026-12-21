import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { WebSocket } from 'ws';
import { sessions } from '@opencompany/db/schema';
import { generateToken, hashToken } from './auth/token.ts';
import { createHarness, json, type Harness } from './testing/harness.ts';

describe('mobile app sign-in', () => {
  let t: Harness;
  const verifier = generateToken();
  const challenge = createHash('sha256').update(verifier).digest('base64url');

  const start = (cookie?: string, proof = challenge) =>
    t.fetch(`/auth/mobile?challenge=${proof}`, cookie ? { headers: { cookie } } : {});

  const redeem = (code: string, proof = verifier) =>
    t.fetch('/auth/mobile', {
      ...json({ code, verifier: proof }),
      headers: { 'content-type': 'application/json', 'user-agent': 'opencompany-ios/0.1.0' },
    });

  async function codeFor(email: string) {
    const { cookie } = await t.signUp(email);
    const response = await start(cookie);
    const location = new URL(response.headers.get('location')!);
    return { cookie, response, location, code: location.searchParams.get('code')! };
  }

  async function signedIn(email: string) {
    const { code } = await codeFor(email);
    const body = (await (await redeem(code)).json()) as { token: string };
    return body.token;
  }

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  async function authenticate(documentId: string, headers: Record<string, string>) {
    const url = new URL('/collaboration', await t.listen());
    url.protocol = 'ws:';
    const socket = new WebSocket(url, { headers });
    await new Promise((resolve) => socket.once('open', resolve));
    const reply = new Promise<Buffer>((resolve) => socket.once('message', resolve));
    socket.send(Buffer.from([documentId.length, ...Buffer.from(documentId), 2, 0, 0]));
    const answer = await reply;
    socket.close();
    return { type: answer[documentId.length + 1], outcome: answer[documentId.length + 2] };
  }

  beforeAll(async () => {
    t = await createHarness();
  });

  it('tells the app the server supports it', async () => {
    expect(await (await t.fetch('/auth/options')).json()).toMatchObject({ mobile: true });
  });

  it('sends someone who is not signed in to the sign-in page, then back', async () => {
    const response = await start();
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location')!, 'http://localhost');
    expect(location.pathname).toBe('/sign-in');
    expect(location.searchParams.get('redirect')).toBe(`/auth/mobile?challenge=${challenge}`);
  });

  it('needs a challenge', async () => {
    expect((await t.fetch('/auth/mobile')).status).toBe(400);
    expect((await start(undefined, 'short')).status).toBe(400);
  });

  it('hands a fresh sign-in to the app and ends the browser session', async () => {
    const { cookie, response, location, code } = await codeFor('mobile-fresh@example.com');
    expect(location.protocol).toBe('opencompany:');
    expect(location.host).toBe('auth');
    expect(code).toBeTruthy();
    expect(response.headers.get('set-cookie')).toMatch(/^oc_session=;/);
    await expect(t.client({ cookie, origin: 'http://localhost' }).users.me()).rejects.toThrow();
  });

  it('asks for the password again when the browser session is old', async () => {
    const { cookie } = await t.signUp('mobile-old@example.com');
    const token = decodeURIComponent(cookie.slice('oc_session='.length));
    await t.db
      .update(sessions)
      .set({ createdAt: new Date(Date.now() - 10 * 60 * 1000) })
      .where(eq(sessions.tokenHash, hashToken(token)));
    const response = await start(cookie);
    expect(new URL(response.headers.get('location')!, 'http://localhost').pathname).toBe(
      '/sign-in',
    );
  });

  it('sends guests to the sign-in page', async () => {
    const guest = await t.fetch('/auth/guest', json({ name: 'Visitor' }));
    const cookie = guest.headers.get('set-cookie')!.split(';')[0]!;
    const response = await start(cookie);
    expect(new URL(response.headers.get('location')!, 'http://localhost').pathname).toBe(
      '/sign-in',
    );
  });

  it('redeems the code once, only with the verifier, for an app session', async () => {
    const { code } = await codeFor('mobile-redeem@example.com');
    expect((await redeem(code, generateToken())).status).toBe(400);

    const { code: second } = await codeFor('mobile-redeem-2@example.com');
    const redeemed = await redeem(second);
    expect(redeemed.status).toBe(201);
    expect(redeemed.headers.get('set-cookie')).toBeNull();
    const body = (await redeemed.json()) as {
      token: string;
      expiresAt: string;
      user: { email: string };
    };
    expect(body.token).toMatch(/^ocs_/);
    expect(new Date(body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(body.user.email).toBe('mobile-redeem-2@example.com');
    expect((await redeem(second)).status).toBe(400);

    const [session] = await t.db
      .select({ userAgent: sessions.userAgent })
      .from(sessions)
      .where(eq(sessions.tokenHash, hashToken(body.token)));
    expect(session?.userAgent).toBe('opencompany-ios/0.1.0');
  });

  it('accepts the app session as a bearer token on every API', async () => {
    const token = await signedIn('mobile-bearer@example.com');
    const rpc = t.client(bearer(token));
    expect(await rpc.users.me()).toMatchObject({ email: 'mobile-bearer@example.com' });

    const created = await t.fetch('/api/workspaces', {
      ...json({ name: 'Pocket', slug: 'pocket' }),
      headers: { 'content-type': 'application/json', ...bearer(token) },
    });
    expect(created.status).toBe(200);
    const workspaces = await t.fetch('/api/workspaces', { headers: bearer(token) });
    expect(await workspaces.json()).toMatchObject([{ slug: 'pocket' }]);
  });

  it('opens pages live with the app session as a bearer token', async () => {
    const token = await signedIn('mobile-pages@example.com');
    const rpc = t.client(bearer(token));
    const workspace = await rpc.workspaces.create({ name: 'Notes', slug: 'notes' });
    const page = await rpc.documents.create({ workspaceId: workspace.id, title: 'Plan' });
    expect(await authenticate(page.id, bearer(token))).toEqual({ type: 2, outcome: 2 });
    expect(await authenticate(page.id, bearer(`${token}x`))).toEqual({ type: 2, outcome: 1 });
  });

  it('extends an app session while it is used', async () => {
    const token = await signedIn('mobile-renew@example.com');
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await t.db
      .update(sessions)
      .set({ expiresAt: soon })
      .where(eq(sessions.tokenHash, hashToken(token)));
    await t.client(bearer(token)).users.me();
    const [session] = await t.db
      .select({ expiresAt: sessions.expiresAt })
      .from(sessions)
      .where(eq(sessions.tokenHash, hashToken(token)));
    expect(session!.expiresAt.getTime()).toBeGreaterThan(soon.getTime());
  });

  it('signs the app out', async () => {
    const token = await signedIn('mobile-out@example.com');
    const out = await t.fetch('/auth/sign-out', { method: 'POST', headers: bearer(token) });
    expect(out.status).toBe(204);
    await expect(t.client(bearer(token)).users.me()).rejects.toThrow();
  });

  it('does not take an API key as an app session', async () => {
    const token = await signedIn('mobile-key@example.com');
    const key = await t.client(bearer(token)).apiKeys.create({ name: 'script' });
    expect(key.token).toMatch(/^oc_/);
    const out = await t.fetch('/auth/sign-out', { method: 'POST', headers: bearer(key.token) });
    expect(out.status).toBe(204);
    expect(await t.client(bearer(key.token)).users.me()).toMatchObject({
      email: 'mobile-key@example.com',
    });
  });
});
