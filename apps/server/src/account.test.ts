import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness, origin } from './testing/harness.ts';

describe('account', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;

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
