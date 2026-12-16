import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { ephemeralMessages } from '@opencompany/db/schema';
import { createHarness } from './testing/harness.ts';

describe('ephemerals', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof join>>;
  let alice: Awaited<ReturnType<typeof join>>;
  let workspaceId: string;
  let accounts = 0;

  async function join() {
    const person = await t.signUp(`person${++accounts}@example.com`);
    if (workspaceId) {
      const { token } = await owner.rpc.invitations.create({ workspaceId });
      await person.rpc.invitations.accept({ token });
    }
    return { ...person, id: (await person.rpc.users.me()).id };
  }

  beforeAll(async () => {
    t = await createHarness();
    owner = await join();
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    alice = await join();
  });

  it('lets a bot reply to one person as itself', async () => {
    const created = await owner.rpc.bots.create({ workspaceId, name: 'Helper' });
    const { token } = await owner.rpc.bots.keys.create({ botId: created.id, name: 'default' });
    const bot = t.client({ authorization: `Bearer ${token}` });
    const channel = await owner.rpc.channels.create({ workspaceId, name: 'help' });
    for (const userId of [alice.id, created.id])
      await owner.rpc.channels.addMember({ channelId: channel.id, userId });

    const sent = await bot.ephemerals.send({
      channelId: channel.id,
      recipientId: alice.id,
      body: 'Only you can see this',
    });
    expect(sent).toMatchObject({ authorId: created.id, body: 'Only you can see this' });
    expect(await alice.rpc.ephemerals.list({ channelId: channel.id })).toMatchObject([
      { id: sent.id, authorId: created.id },
    ]);
    expect(await owner.rpc.ephemerals.list({ channelId: channel.id })).toEqual([]);
  });

  it('forgets them after a day', async () => {
    const created = await owner.rpc.bots.create({ workspaceId, name: 'Forgetful' });
    const { token } = await owner.rpc.bots.keys.create({ botId: created.id, name: 'default' });
    const bot = t.client({ authorization: `Bearer ${token}` });
    const channel = await owner.rpc.channels.create({ workspaceId, name: 'fleeting' });
    for (const userId of [alice.id, created.id])
      await owner.rpc.channels.addMember({ channelId: channel.id, userId });
    const sent = await bot.ephemerals.send({
      channelId: channel.id,
      recipientId: alice.id,
      body: 'This will not last',
    });
    await t.db
      .update(ephemeralMessages)
      .set({ createdAt: new Date(Date.now() - 25 * 3600_000) })
      .where(eq(ephemeralMessages.id, sent.id));
    expect(await alice.rpc.ephemerals.list({ channelId: channel.id })).toEqual([]);
    await t.bots.sweep();
    expect(
      await t.db.select().from(ephemeralMessages).where(eq(ephemeralMessages.id, sent.id)),
    ).toEqual([]);
  });

  it('keeps people from sending them', async () => {
    const channel = await owner.rpc.channels.create({ workspaceId, name: 'people' });
    await expect(
      owner.rpc.ephemerals.send({ channelId: channel.id, recipientId: owner.id, body: 'hi' }),
    ).rejects.toThrow('Only bots send private replies');
  });
});
