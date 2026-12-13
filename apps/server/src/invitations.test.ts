import { eq } from 'drizzle-orm';
import { invitations } from '@opencompany/db/schema';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness } from './testing/harness.ts';

describe('invitations', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let workspaceId: string;
  let accounts = 0;

  const newcomer = () => t.signUp(`newcomer${++accounts}@example.com`);
  const invite = (role: 'admin' | 'member' = 'member') =>
    owner.rpc.invitations.create({ workspaceId, role });
  const notFound = { code: 'NOT_FOUND' };

  beforeAll(async () => {
    t = await createHarness();
    owner = await t.signUp('owner@example.com');
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
  });

  it('shows where it leads before signing in', async () => {
    const { token, expiresAt } = await invite();
    expect(await t.client({}).invitations.preview({ token })).toEqual({
      workspace: { name: 'Acme', slug: 'acme' },
      role: 'member',
      expiresAt,
    });
  });

  it('admits the person who accepts it and records the join', async () => {
    const { id, token } = await invite();
    const person = await newcomer();
    const personId = (await person.rpc.users.me()).id;

    expect(await person.rpc.invitations.accept({ token })).toEqual({ workspaceId, role: 'member' });
    expect(await owner.rpc.workspaces.members({ workspaceId })).toContainEqual(
      expect.objectContaining({ userId: personId, role: 'member' }),
    );
    expect((await owner.rpc.events.list({ workspaceId })).at(-1)).toMatchObject({
      type: 'member.joined',
      actorId: personId,
      data: { userId: personId, role: 'member', invitationId: id },
    });
  });

  it('works only once, even when accepted at the same time', async () => {
    const { token } = await invite();
    const [first, second] = await Promise.all([newcomer(), newcomer()]);
    const results = await Promise.allSettled([
      first.rpc.invitations.accept({ token }),
      second.rpc.invitations.accept({ token }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect((await newcomer()).rpc.invitations.accept({ token })).rejects.toMatchObject(
      notFound,
    );
  });

  it('is not used up by someone who is already a member', async () => {
    const { id, token } = await invite();
    await expect(owner.rpc.invitations.accept({ token })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(await owner.rpc.invitations.list({ workspaceId })).toContainEqual(
      expect.objectContaining({ id }),
    );
  });

  it('stops working when expired or revoked', async () => {
    const expired = await invite();
    await t.db
      .update(invitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invitations.id, expired.id));
    await expect(t.client({}).invitations.preview({ token: expired.token })).rejects.toMatchObject(
      notFound,
    );
    await expect(
      (await newcomer()).rpc.invitations.accept({ token: expired.token }),
    ).rejects.toMatchObject(notFound);

    const revoked = await invite();
    await owner.rpc.invitations.revoke({ invitationId: revoked.id });
    await expect(
      (await newcomer()).rpc.invitations.accept({ token: revoked.token }),
    ).rejects.toMatchObject(notFound);

    const pending = await owner.rpc.invitations.list({ workspaceId });
    expect(pending.map(({ id }) => id)).not.toContain(expired.id);
    expect(pending.map(({ id }) => id)).not.toContain(revoked.id);
  });

  it('grants the invited role', async () => {
    const admin = await newcomer();
    await admin.rpc.invitations.accept({ token: (await invite('admin')).token });
    await expect(admin.rpc.invitations.create({ workspaceId })).resolves.toMatchObject({
      role: 'member',
    });
  });

  it('can only be managed by owners and admins', async () => {
    const member = await newcomer();
    await member.rpc.invitations.accept({ token: (await invite()).token });
    await expect(member.rpc.invitations.create({ workspaceId })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(member.rpc.invitations.list({ workspaceId })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const outsider = await newcomer();
    await expect(outsider.rpc.invitations.list({ workspaceId })).rejects.toMatchObject(notFound);
    await expect(
      outsider.rpc.invitations.revoke({ invitationId: (await invite()).id }),
    ).rejects.toMatchObject(notFound);
  });

  it('cannot be accepted by a bot', async () => {
    const bot = await owner.rpc.bots.create({ workspaceId, name: 'Helper' });
    const { token: key } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
    const { token } = await invite();
    await expect(
      t.client({ authorization: `Bearer ${key}` }).invitations.accept({ token }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
