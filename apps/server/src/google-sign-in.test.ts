import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { createHarness, json, origin, type Harness } from './testing/harness.ts';
type Server = Awaited<ReturnType<Harness['startInstance']>>;

function account(subject: string, email: string, emailVerified = true) {
  return { subject, email, emailVerified, name: `Person ${subject}` };
}

async function viaGoogle(
  server: Pick<Server, 'fetch'>,
  code: string,
  { redirect, intent, cookie }: { redirect?: string; intent?: 'link'; cookie?: string } = {},
) {
  const query = new URLSearchParams({
    ...(redirect && { redirect }),
    ...(intent && { intent }),
  });
  const start = await server.fetch(`/auth/google?${query.toString()}`, {
    headers: cookie ? { cookie } : {},
  });
  expect(start.status).toBe(302);
  const authorize = new URL(start.headers.get('location')!);
  const flow = start.headers.get('set-cookie')!.split(';')[0]!;
  const callback = await server.fetch(
    `/auth/google/callback?code=${code}&state=${authorize.searchParams.get('state')}`,
    { headers: { cookie: [flow, cookie].filter(Boolean).join('; ') } },
  );
  const session = callback.headers
    .getSetCookie()
    .find((value) => value.startsWith('oc_session='))
    ?.split(';')[0];
  return { status: callback.status, location: callback.headers.get('location'), session };
}

describe('google sign-in', () => {
  let t: Harness;

  beforeAll(async () => {
    t = await createHarness();
  });

  it('creates an account with a verified google email and signs it in', async () => {
    t.googleAccounts.set('new', account('g-new', 'new@example.com'));
    const result = await viaGoogle(t, 'new', { redirect: '/somewhere' });
    expect(result).toMatchObject({ status: 302, location: '/somewhere' });

    const me = await t.client({ cookie: result.session!, origin }).users.me();
    expect(me).toMatchObject({ email: 'new@example.com', name: 'Person g-new' });
    expect(await t.client({ cookie: result.session!, origin }).account.signInMethods()).toEqual({
      password: false,
      google: { email: 'new@example.com' },
    });

    const again = await viaGoogle(t, 'new');
    expect(again).toMatchObject({ status: 302, location: '/' });
    expect(again.session).toBeDefined();
  });

  it('only sends people back to this server', async () => {
    t.googleAccounts.set('redirect', account('g-redirect', 'redirect@example.com'));
    for (const redirect of [
      '//evil.example',
      '/\\evil.example',
      '/\t/evil.example',
      '/\n/evil.example',
      '/.//evil.example',
      '/..//evil.example',
      '/a/..//evil.example',
      '/%2e//evil.example',
      '/./\\evil.example',
    ])
      expect(await viaGoogle(t, 'redirect', { redirect })).toMatchObject({
        status: 302,
        location: '/',
      });
  });

  it('refuses a callback whose state does not match the browser', async () => {
    t.googleAccounts.set('forged', account('g-forged', 'forged@example.com'));
    const start = await t.fetch('/auth/google');
    const flow = start.headers.get('set-cookie')!.split(';')[0]!;
    const callback = await t.fetch('/auth/google/callback?code=forged&state=attacker', {
      headers: { cookie: flow },
    });
    expect(callback.headers.get('location')).toBe('/sign-in?error=google_failed');
    expect(
      (await t.fetch('/auth/google/callback?code=forged&state=x')).headers.get('location'),
    ).toBe('/sign-in?error=google_failed');
  });

  it('refuses google accounts whose email google has not verified', async () => {
    t.googleAccounts.set('unverified', account('g-unverified', 'unverified@example.com', false));
    expect(await viaGoogle(t, 'unverified')).toMatchObject({
      location: '/sign-in?error=google_unverified',
      session: undefined,
    });
  });

  it('links an existing account only once its email is proven', async () => {
    await t.signUp('owner@example.com');
    t.googleAccounts.set('owner', account('g-owner', 'owner@example.com'));
    expect(await viaGoogle(t, 'owner')).toMatchObject({
      location: '/sign-in?error=account_exists',
      session: undefined,
    });

    await t.fetch('/auth/password-reset', json({ email: 'owner@example.com' }));
    await vi.waitFor(() =>
      expect(t.mails.some((mail) => mail.to === 'owner@example.com')).toBe(true),
    );
    const mail = t.mails.find((sent) => sent.to === 'owner@example.com')!;
    const token = new URL(/http\S+/.exec(mail.text)![0]).searchParams.get('token')!;
    await t.fetch(
      '/auth/password-reset/confirm',
      json({ token, password: 'a-brand-new-password' }),
    );

    const linked = await viaGoogle(t, 'owner');
    expect(linked.location).toBe('/');
    const me = await t.client({ cookie: linked.session!, origin }).users.me();
    expect(me.email).toBe('owner@example.com');
  });

  it('connects google from settings and keeps a way to sign in', async () => {
    const { cookie } = await t.signUp('settings@example.com');
    const rpc = t.client({ cookie, origin });
    t.googleAccounts.set('work', account('g-work', 'work@gmail.example'));

    const connected = await viaGoogle(t, 'work', {
      intent: 'link',
      redirect: '/settings/security',
      cookie,
    });
    expect(connected.location).toBe('/settings/security');
    expect(await rpc.account.signInMethods()).toEqual({
      password: true,
      google: { email: 'work@gmail.example' },
    });

    const signedIn = await viaGoogle(t, 'work');
    expect((await t.client({ cookie: signedIn.session!, origin }).users.me()).email).toBe(
      'settings@example.com',
    );

    const { cookie: otherCookie } = await t.signUp('other@example.com');
    expect(
      (await viaGoogle(t, 'work', { intent: 'link', redirect: '/settings', cookie: otherCookie }))
        .location,
    ).toBe('/settings?error=google_in_use');

    await rpc.account.disconnectGoogle();
    expect((await rpc.account.signInMethods()).google).toBeNull();
    expect((await viaGoogle(t, 'work')).location).toBe('/');
  });

  it('lets a google-only account set its first password and requires it before disconnecting', async () => {
    t.googleAccounts.set('only', account('g-only', 'only@example.com'));
    const { session } = await viaGoogle(t, 'only');
    const rpc = t.client({ cookie: session!, origin });

    await expect(rpc.account.disconnectGoogle()).rejects.toThrow('Set a password first');
    await rpc.account.changePassword({ newPassword: 'first-password-ever' });
    await expect(
      rpc.account.changePassword({ newPassword: 'second-password-now' }),
    ).rejects.toThrow('current password');
    await rpc.account.disconnectGoogle();

    const signIn = await t.fetch(
      '/auth/sign-in',
      json({ email: 'only@example.com', password: 'first-password-ever' }),
    );
    expect(signIn.status).toBe(200);
  });

  it('needs an invitation on an invite-only server once someone has joined', async () => {
    const fresh = await createHarness();
    const server = await fresh.startInstance({ signUpMode: 'invite' });
    fresh.googleAccounts.set('first', account('g-first', 'first@example.com'));
    fresh.googleAccounts.set('stranger', account('g-stranger', 'stranger@example.com'));
    fresh.googleAccounts.set('invited', account('g-invited', 'invited@example.com'));

    const first = await viaGoogle(server, 'first');
    expect(first.location).toBe('/');
    expect(await viaGoogle(server, 'stranger', { redirect: '/team' })).toMatchObject({
      location: '/sign-in?redirect=%2Fteam&error=invitation_required',
      session: undefined,
    });

    const owner = server.client({ cookie: first.session!, origin });
    const workspace = await owner.workspaces.create({ name: 'Invite only', slug: 'invite-only' });
    const { token } = await owner.invitations.create({ workspaceId: workspace.id });
    const invited = await viaGoogle(server, 'invited', { redirect: `/invite/${token}` });
    expect(invited).toMatchObject({ location: `/invite/${token}` });
    expect(invited.session).toBeDefined();
  });

  it('does not offer google when the server has no client', async () => {
    const fresh = await createHarness();
    const server = await fresh.startInstance({ google: false });
    expect((await server.fetch('/auth/google')).status).toBe(404);
    expect(await (await server.fetch('/auth/options')).json()).toMatchObject({ google: false });
  });
});
