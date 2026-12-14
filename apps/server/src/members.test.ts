import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness, nextEvent } from './testing/harness.ts';

describe('members', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let accounts = 0;

  const forbidden = { code: 'FORBIDDEN' };
  const conflict = { code: 'CONFLICT' };

  async function workspace() {
    const slug = `team-${++accounts}`;
    return (await owner.rpc.workspaces.create({ name: slug, slug })).id;
  }

  async function join(workspaceId: string, role: 'admin' | 'member' = 'member') {
    const person = await t.signUp(`person${++accounts}@example.com`);
    const { token } = await owner.rpc.invitations.create({ workspaceId, role });
    await person.rpc.invitations.accept({ token });
    return { rpc: person.rpc, cookie: person.cookie, id: (await person.rpc.users.me()).id };
  }

  beforeAll(async () => {
    t = await createHarness();
    owner = await t.signUp('owner@example.com');
  });

  it('lets owners change any role and records it', async () => {
    const workspaceId = await workspace();
    const person = await join(workspaceId);

    await owner.rpc.members.updateRole({ workspaceId, userId: person.id, role: 'owner' });
    expect(await owner.rpc.members.list({ workspaceId })).toContainEqual(
      expect.objectContaining({ userId: person.id, role: 'owner' }),
    );
    expect((await owner.rpc.events.list({ workspaceId })).at(-1)).toMatchObject({
      type: 'member.role_changed',
      data: { userId: person.id, from: 'member', to: 'owner' },
    });
  });

  it('lets admins manage members but not admins or owners', async () => {
    const workspaceId = await workspace();
    const admin = await join(workspaceId, 'admin');
    const otherAdmin = await join(workspaceId, 'admin');
    const member = await join(workspaceId);
    const ownerId = (await owner.rpc.users.me()).id;

    await expect(
      admin.rpc.members.updateRole({ workspaceId, userId: member.id, role: 'admin' }),
    ).resolves.toEqual({
      userId: member.id,
      role: 'admin',
    });
    await expect(
      admin.rpc.members.updateRole({ workspaceId, userId: otherAdmin.id, role: 'member' }),
    ).rejects.toMatchObject(forbidden);
    await expect(admin.rpc.members.remove({ workspaceId, userId: ownerId })).rejects.toMatchObject(
      forbidden,
    );
    await expect(
      admin.rpc.members.updateRole({ workspaceId, userId: admin.id, role: 'owner' }),
    ).rejects.toMatchObject(forbidden);
  });

  it('gives members no say over others', async () => {
    const workspaceId = await workspace();
    const member = await join(workspaceId);
    const other = await join(workspaceId);
    await expect(
      member.rpc.members.remove({ workspaceId, userId: other.id }),
    ).rejects.toMatchObject(forbidden);
    await expect(
      member.rpc.members.updateRole({ workspaceId, userId: member.id, role: 'admin' }),
    ).rejects.toMatchObject(forbidden);
  });

  it('always keeps an owner', async () => {
    const workspaceId = await workspace();
    const ownerId = (await owner.rpc.users.me()).id;
    await expect(owner.rpc.members.leave({ workspaceId })).rejects.toMatchObject(conflict);
    await expect(
      owner.rpc.members.updateRole({ workspaceId, userId: ownerId, role: 'admin' }),
    ).rejects.toMatchObject(conflict);

    const successor = await join(workspaceId);
    await owner.rpc.members.updateRole({ workspaceId, userId: successor.id, role: 'owner' });
    await owner.rpc.members.leave({ workspaceId });
    expect(await successor.rpc.members.list({ workspaceId })).toEqual([
      expect.objectContaining({ userId: successor.id, role: 'owner' }),
    ]);
  });

  it('never lets two owners demote each other into none', async () => {
    const workspaceId = await workspace();
    const ownerId = (await owner.rpc.users.me()).id;
    const coOwner = await join(workspaceId);
    await owner.rpc.members.updateRole({ workspaceId, userId: coOwner.id, role: 'owner' });

    const results = await Promise.allSettled([
      owner.rpc.members.updateRole({ workspaceId, userId: coOwner.id, role: 'member' }),
      coOwner.rpc.members.updateRole({ workspaceId, userId: ownerId, role: 'member' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    const owners = (
      await coOwner.rpc.members
        .list({ workspaceId })
        .catch(() => owner.rpc.members.list({ workspaceId }))
    ).filter((member) => member.role === 'owner');
    expect(owners).toHaveLength(1);
  });

  it('cuts off access, including open streams, when removed', async () => {
    const workspaceId = await workspace();
    const member = await join(workspaceId);
    const head = (await owner.rpc.events.list({ workspaceId })).at(-1)!.seq;
    const stream = await member.rpc.events.subscribe({ workspaceId, after: head });

    await owner.rpc.members.remove({ workspaceId, userId: member.id });
    await expect(nextEvent(stream)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(member.rpc.members.list({ workspaceId })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect((await owner.rpc.events.list({ workspaceId })).at(-1)).toMatchObject({
      type: 'member.removed',
      data: { userId: member.id },
    });
  });

  it('records leaving as the member themselves', async () => {
    const workspaceId = await workspace();
    const member = await join(workspaceId);
    await member.rpc.members.leave({ workspaceId });
    expect((await owner.rpc.events.list({ workspaceId })).at(-1)).toMatchObject({
      type: 'member.removed',
      actorId: member.id,
      data: { userId: member.id },
    });
  });

  it('keeps bots as members managed through the bots API', async () => {
    const workspaceId = await workspace();
    const bot = await owner.rpc.bots.create({ workspaceId, name: 'Helper' });
    const badRequest = { code: 'BAD_REQUEST' };
    await expect(
      owner.rpc.members.updateRole({ workspaceId, userId: bot.id, role: 'admin' }),
    ).rejects.toMatchObject(badRequest);
    await expect(owner.rpc.members.remove({ workspaceId, userId: bot.id })).rejects.toMatchObject(
      badRequest,
    );
  });
});
