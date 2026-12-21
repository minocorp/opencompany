import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { createHarness, json, type Harness } from './testing/harness.ts';

const password = 'correct-horse-battery';

describe('sign-up and password reset', () => {
  let t: Harness;

  beforeAll(async () => {
    t = await createHarness();
  });

  it('lets only the first person or someone invited join an invite-only server', async () => {
    const fresh = await createHarness();
    const server = await fresh.startInstance({ signUpMode: 'invite' });
    const signUp = (email: string, invitation?: string) =>
      server.fetch('/auth/sign-up', json({ name: 'Someone', email, password, invitation }));

    expect(await (await server.fetch('/auth/options')).json()).toEqual({
      signUp: 'invite',
      passwordReset: true,
      google: true,
      mobile: true,
      maxUploadBytes: 1024 * 1024,
      pageEditor: 1,
    });
    const first = await signUp('first@example.com');
    expect(first.status).toBe(201);
    expect((await signUp('stranger@example.com')).status).toBe(403);

    const cookie = first.headers.get('set-cookie')!.split(';')[0]!;
    const owner = server.client({ cookie, origin: 'http://localhost' });
    const workspace = await owner.workspaces.create({ name: 'Invite only', slug: 'invite-only' });
    const { token } = await owner.invitations.create({ workspaceId: workspace.id });
    expect((await signUp('invited@example.com', 'not-a-token')).status).toBe(403);
    expect((await signUp('invited@example.com', token)).status).toBe(201);
  });

  it('resets a forgotten password through a one-time link', async () => {
    await t.signUp('forgot@example.com');
    const request = () => t.fetch('/auth/password-reset', json({ email: 'forgot@example.com' }));
    expect((await request()).status).toBe(204);
    expect((await request()).status).toBe(204);
    expect(
      (await t.fetch('/auth/password-reset', json({ email: 'nobody@example.com' }))).status,
    ).toBe(204);

    await vi.waitFor(() => expect(t.mails).toHaveLength(1));
    const [mail] = t.mails;
    expect(mail).toMatchObject({
      to: 'forgot@example.com',
      subject: 'Reset your opencompany password',
    });
    const token = new URL(/http\S+/.exec(mail!.text)![0]).searchParams.get('token')!;

    const confirm = (value: string) =>
      t.fetch(
        '/auth/password-reset/confirm',
        json({ token: value, password: 'a-brand-new-password' }),
      );
    expect((await confirm('wrong')).status).toBe(400);
    const done = await confirm(token);
    expect(done.status).toBe(204);
    expect(done.headers.get('set-cookie')).toContain('session');
    expect((await confirm(token)).status).toBe(400);

    const signIn = (value: string) =>
      t.fetch('/auth/sign-in', json({ email: 'forgot@example.com', password: value }));
    expect((await signIn(password)).status).toBe(401);
    expect((await signIn('a-brand-new-password')).status).toBe(200);
  });
});
