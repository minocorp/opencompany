import { createHash } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { generateToken } from './auth/token.ts';
import { sendToPublicHost } from './notifications/push.ts';
import { createHarness, json, origin, type Harness } from './testing/harness.ts';
type Person = Awaited<ReturnType<Harness['signUp']>> & { id: string };

async function next<Item>(stream: AsyncIterator<Item>) {
  const result = await stream.next();
  if (result.done) throw new Error('the stream ended');
  return result.value;
}

describe('desktop app', () => {
  let t: Harness;
  let alice: Person;
  let bob: Person;
  let channelId: string;
  const controllers: AbortController[] = [];

  async function person(email: string) {
    const signedUp = await t.signUp(email);
    return { ...signedUp, id: (await signedUp.rpc.users.me()).id };
  }

  async function openStream(who: Person, server: Pick<Harness, 'client'> = t) {
    const controller = new AbortController();
    controllers.push(controller);
    const stream = await server
      .client({ cookie: who.cookie, origin })
      .notifications.stream(undefined, { signal: controller.signal });
    const connected = await next(stream);
    if (connected.type !== 'connected') throw new Error('expected connected first');
    return { stream, connectionId: connected.data.connectionId, close: () => controller.abort() };
  }

  const pushedTo = (endpoint: string) => t.pushed.filter((push) => push.endpoint === endpoint);

  beforeAll(async () => {
    t = await createHarness();
    alice = await person('desktop-alice@example.com');
    bob = await person('desktop-bob@example.com');
    const { id: workspaceId } = await alice.rpc.workspaces.create({
      name: 'Desktop',
      slug: 'desktop',
    });
    const { token } = await alice.rpc.invitations.create({ workspaceId });
    await bob.rpc.invitations.accept({ token });
    channelId = (await alice.rpc.channels.create({ workspaceId, name: 'desk' })).id;
    await bob.rpc.channels.join({ channelId });
  });

  afterEach(() => {
    for (const controller of controllers.splice(0)) controller.abort();
  });

  describe('notification stream', () => {
    const device = 'https://push.example.com/bob-browser';

    beforeAll(async () => {
      await bob.rpc.notifications.subscribe({
        endpoint: device,
        keys: { p256dh: 'BKey', auth: 'secret' },
      });
    });

    it('sends what push would send, and skips push while the person is at the desktop', async () => {
      const { stream } = await openStream(bob);
      const before = pushedTo(device).length;

      await alice.rpc.messages.send({ channelId, body: `hey <@${bob.id}>` });
      expect(await next(stream)).toEqual({
        type: 'notification',
        data: {
          title: '#desk',
          body: 'desktop-alice: hey @desktop-bob',
          url: `/desktop/c/${channelId}`,
          tag: channelId,
        },
      });

      const sentinel = await openStream(alice);
      await bob.rpc.messages.send({ channelId, body: `<@${alice.id}>` });
      await next(sentinel.stream);
      expect(pushedTo(device)).toHaveLength(before);
    });

    it('pushes to browsers again while the desktop is away', async () => {
      const { stream, connectionId } = await openStream(bob);
      await bob.rpc.notifications.setAway({ connectionId, away: true });
      const before = pushedTo(device).length;

      await alice.rpc.messages.send({ channelId, body: `away <@${bob.id}>` });
      expect(await next(stream)).toMatchObject({ type: 'notification' });
      await vi.waitFor(() => expect(pushedTo(device)).toHaveLength(before + 1));

      await bob.rpc.notifications.setAway({ connectionId, away: false });
      await alice.rpc.messages.send({ channelId, body: `back <@${bob.id}>` });
      expect(await next(stream)).toMatchObject({ type: 'notification' });
      expect(pushedTo(device)).toHaveLength(before + 1);
    });

    it('pushes to browsers again once the desktop disconnects', async () => {
      const { close } = await openStream(bob);
      close();
      const before = pushedTo(device).length;
      await vi.waitFor(async () => {
        await alice.rpc.messages.send({ channelId, body: `gone <@${bob.id}>` });
        expect(pushedTo(device).length).toBeGreaterThan(before);
      });
    });

    it('reaches a desktop connected to another server instance', async () => {
      const other = await t.startInstance();
      const { stream } = await openStream(bob, other);
      await alice.rpc.messages.send({ channelId, body: `elsewhere <@${bob.id}>` });
      expect(await next(stream)).toMatchObject({
        type: 'notification',
        data: { title: '#desk', tag: channelId },
      });
      await other.lifecycle.shutdown();
    });

    it('ends open streams when the server shuts down', async () => {
      const server = await t.startInstance();
      const { stream } = await openStream(alice, server);
      const ended = (async () => {
        try {
          while (!(await stream.next()).done);
        } catch {}
        return 'ended';
      })();

      await server.lifecycle.shutdown();
      const hung = new Promise((resolve) => setTimeout(() => resolve('still open'), 2000));
      expect(await Promise.race([ended, hung])).toBe('ended');
    });

    it('never pushes to private addresses', async () => {
      for (const endpoint of [
        'https://127.0.0.1/push',
        'https://10.0.0.5/push',
        'https://[::1]/push',
        'https://localhost/push',
      ])
        await expect(
          sendToPublicHost({ endpoint, keys: { p256dh: 'BKey', auth: 'secret' } }, 'hello'),
        ).rejects.toThrow('public addresses');
    });

    it('lets only its owner mark a connection away', async () => {
      const { connectionId } = await openStream(bob);
      await expect(
        alice.rpc.notifications.setAway({ connectionId, away: true }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  });

  describe('google sign-in through the system browser', () => {
    const verifier = generateToken();
    const challenge = createHash('sha256').update(verifier).digest('base64url');

    async function viaBrowser(code: string, query: Record<string, string>) {
      const start = await t.fetch(`/auth/google?${new URLSearchParams(query).toString()}`);
      if (start.status !== 302) return { status: start.status, location: null };
      const authorize = new URL(start.headers.get('location')!);
      const flow = start.headers.get('set-cookie')!.split(';')[0]!;
      const callback = await t.fetch(
        `/auth/google/callback?code=${code}&state=${authorize.searchParams.get('state')}`,
        { headers: { cookie: flow } },
      );
      expect(callback.headers.getSetCookie().some((c) => c.startsWith('oc_session='))).toBe(false);
      return { status: callback.status, location: new URL(callback.headers.get('location')!) };
    }

    const redeem = (code: string, proof: string, from = origin) =>
      t.fetch('/auth/desktop', {
        ...json({ code, verifier: proof }),
        headers: { 'content-type': 'application/json', origin: from },
      });

    it('returns a one-time code to the app, which only the challenger can redeem', async () => {
      t.googleAccounts.set('desk', {
        subject: 'g-desk',
        email: 'desk@example.com',
        emailVerified: true,
        name: 'Desk',
      });
      const { location } = await viaBrowser('desk', {
        client: 'desktop',
        challenge,
        redirect: '/desktop',
      });
      expect(location?.protocol).toBe('opencompany:');
      expect(location?.searchParams.get('redirect')).toBe('/desktop');
      const code = location!.searchParams.get('code')!;

      expect((await redeem(code, generateToken())).status).toBe(400);
      expect((await redeem(code, verifier)).status).toBe(400);

      const again = await viaBrowser('desk', { client: 'desktop', challenge });
      const second = again.location!.searchParams.get('code')!;
      expect((await redeem(second, verifier, 'https://evil.example')).status).toBe(403);
      const redeemed = await redeem(second, verifier);
      expect(redeemed.status).toBe(204);
      const cookie = redeemed.headers.get('set-cookie')!.split(';')[0]!;
      expect(await t.client({ cookie, origin }).users.me()).toMatchObject({
        email: 'desk@example.com',
      });
      expect((await redeem(second, verifier)).status).toBe(400);
    });

    it('sends failures back to the app', async () => {
      t.googleAccounts.set('unverified-desk', {
        subject: 'g-unverified-desk',
        email: 'unverified-desk@example.com',
        emailVerified: false,
        name: 'Nope',
      });
      const { location } = await viaBrowser('unverified-desk', { client: 'desktop', challenge });
      expect(location?.href).toBe('opencompany://auth?error=google_unverified&redirect=%2F');
    });

    it('needs a challenge', async () => {
      expect((await viaBrowser('desk', { client: 'desktop' })).status).toBe(400);
      expect((await viaBrowser('desk', { client: 'desktop', challenge: 'short' })).status).toBe(
        400,
      );
    });
  });
});
