import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import {
  auditLogs,
  events,
  messages,
  oauthClients,
  oauthConnections,
  passwordResets,
  sessions,
  users,
} from '@opencompany/db/schema';
import { createHarness, json, origin, type Harness } from './testing/harness.ts';

describe('account', () => {
  let t: Harness;

  async function signIn(email: string, password: string, userAgent: string) {
    const response = await t.fetch('/auth/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, 'user-agent': userAgent },
      body: JSON.stringify({ email, password }),
    });
    const cookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
    return { status: response.status, rpc: t.client({ cookie, origin }) };
  }

  beforeAll(async () => {
    t = await createHarness();
  });

  it('lists the devices you are signed in on and signs them out', async () => {
    await t.signUp('devices@example.com');
    const laptop = await signIn('devices@example.com', 'correct-horse-battery', 'Laptop Safari');
    const phone = await signIn('devices@example.com', 'correct-horse-battery', 'Phone Chrome');

    const listed = await laptop.rpc.account.sessions();
    expect(listed).toHaveLength(3);
    expect(listed.find(({ current }) => current)).toMatchObject({ userAgent: 'Laptop Safari' });

    const phoneSession = listed.find(({ userAgent }) => userAgent === 'Phone Chrome')!;
    await laptop.rpc.account.signOutSession({ sessionId: phoneSession.id });
    await expect(phone.rpc.users.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(
      laptop.rpc.account.signOutSession({ sessionId: listed.find(({ current }) => current)!.id }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await laptop.rpc.account.signOutOtherSessions();
    expect(await laptop.rpc.account.sessions()).toMatchObject([{ current: true }]);
  });

  it('changes the password and signs out everywhere else', async () => {
    const first = await t.signUp('password@example.com');
    const other = await signIn('password@example.com', 'correct-horse-battery', 'Tablet');

    await expect(
      first.rpc.account.changePassword({
        currentPassword: 'wrong-password',
        newPassword: 'staple-battery-horse',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await first.rpc.account.changePassword({
      currentPassword: 'correct-horse-battery',
      newPassword: 'staple-battery-horse',
    });

    expect(await first.rpc.users.me()).toMatchObject({ email: 'password@example.com' });
    await expect(other.rpc.users.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect((await signIn('password@example.com', 'correct-horse-battery', 'x')).status).toBe(401);
    expect((await signIn('password@example.com', 'staple-battery-horse', 'x')).status).toBe(200);
  });

  it('needs a signed-in session, not an API key, to manage sign-in', async () => {
    const { rpc } = await t.signUp('keyed@example.com');
    const { token } = await rpc.apiKeys.create({ name: 'cli' });
    const keyed = t.client({ authorization: `Bearer ${token}` });

    await expect(
      keyed.account.changePassword({
        currentPassword: 'correct-horse-battery',
        newPassword: 'taken-over-by-key',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(keyed.account.signOutOtherSessions()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(keyed.apiKeys.create({ name: 'another' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(await rpc.account.sessions()).toHaveLength(1);
  });

  it('disconnects connected apps when the password changes', async () => {
    const { rpc } = await t.signUp('apps@example.com');
    const { id } = await rpc.users.me();
    await t.db.insert(oauthClients).values({
      id: 'https://app.example.com/client.json',
      name: 'Notes app',
      redirectUris: ['https://app.example.com/callback'],
    });
    await t.db
      .insert(oauthConnections)
      .values({ userId: id, clientId: 'https://app.example.com/client.json', write: false });

    await rpc.account.changePassword({
      currentPassword: 'correct-horse-battery',
      newPassword: 'staple-battery-horse',
    });
    expect(
      await t.db.select().from(oauthConnections).where(eq(oauthConnections.userId, id)),
    ).toEqual([]);
  });

  it('forgets expired sign-ins, silent guests and old events, but keeps writers and audit logs', async () => {
    const day = 24 * 60 * 60 * 1000;
    const { rpc } = await t.signUp('purge@example.com');
    const { id } = await rpc.users.me();
    const { id: workspaceId } = await rpc.workspaces.create({ name: 'Purge', slug: 'purge' });
    const old = new Date(Date.now() - 31 * day);
    await t.db.update(events).set({ createdAt: old }).where(eq(events.workspaceId, workspaceId));
    const channel = await rpc.channels.create({ workspaceId, name: 'fresh' });
    await t.db
      .insert(auditLogs)
      .values({ workspaceId, actorId: id, action: 'test', createdAt: old });
    await t.db.insert(sessions).values({ userId: id, tokenHash: 'expired', expiresAt: old });
    await t.db.insert(passwordResets).values({ userId: id, tokenHash: 'expired', expiresAt: old });
    const visit = async (name: string) =>
      ((await (await t.fetch('/auth/guest', json({ name }))).json()) as { id: string }).id;
    const [silent, writer] = [await visit('Silent'), await visit('Writer')];
    await t.db.insert(messages).values({ channelId: channel.id, authorId: writer, body: 'hello' });

    await t.janitor.purge(new Date(Date.now() + 13 * 60 * 60 * 1000));

    expect(await t.db.select().from(users).where(eq(users.id, silent))).toEqual([]);
    expect(await t.db.select().from(users).where(eq(users.id, writer))).toHaveLength(1);
    expect(await t.db.select().from(sessions).where(eq(sessions.userId, id))).toHaveLength(1);
    expect(await rpc.users.me()).toMatchObject({ id });
    expect(await t.db.select().from(passwordResets).where(eq(passwordResets.userId, id))).toEqual(
      [],
    );
    const kept = await t.db
      .select({ createdAt: events.createdAt })
      .from(events)
      .where(eq(events.workspaceId, workspaceId));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.every(({ createdAt }) => createdAt > old)).toBe(true);
    expect(
      await t.db.select().from(auditLogs).where(eq(auditLogs.workspaceId, workspaceId)),
    ).toHaveLength(1);
  });

  it('keeps a time zone you picked by hand', async () => {
    const { rpc } = await t.signUp('time-zone@example.com');
    expect(await rpc.users.me()).toMatchObject({ timeZoneAutomatic: true });
    expect(
      await rpc.users.updateProfile({ timeZone: 'Europe/Paris', timeZoneAutomatic: false }),
    ).toMatchObject({ timeZone: 'Europe/Paris', timeZoneAutomatic: false });
    await expect(rpc.users.updateProfile({ timeZone: 'Mars/Olympus' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });
});
