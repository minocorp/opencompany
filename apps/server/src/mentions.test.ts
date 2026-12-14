import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness } from './testing/harness.ts';

describe('mentions', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let alice: Awaited<ReturnType<typeof join>>;
  let bob: Awaited<ReturnType<typeof join>>;
  let carol: Awaited<ReturnType<typeof join>>;
  let workspaceId: string;
  let general: string;
  let accounts = 0;

  async function join() {
    const person = await t.signUp(`person${++accounts}@example.com`);
    const { token } = await owner.rpc.invitations.create({ workspaceId });
    await person.rpc.invitations.accept({ token });
    return { ...person, id: (await person.rpc.users.me()).id };
  }

  const at = (id: string) => `<@${id}>`;
  const inbox = async (person: typeof bob, status: 'unread' | 'all' = 'unread') =>
    (await person.rpc.mentions.list({ workspaceId, status })).map(({ message }) => message.id);

  beforeAll(async () => {
    t = await createHarness();
    owner = await t.signUp('owner@example.com');
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    [alice, bob, carol] = [await join(), await join(), await join()];
    general = (await alice.rpc.channels.create({ workspaceId, name: 'general' })).id;
  });

  it('records who a message mentions and puts it in their inbox', async () => {
    const message = await alice.rpc.messages.send({
      channelId: general,
      body: `hey ${at(bob.id)} and ${at(bob.id.toUpperCase())}, cc ${at(alice.id)} <@not-a-user>`,
    });
    expect(message.mentions).toEqual([bob.id]);
    expect(await inbox(bob)).toContain(message.id);
    expect(await inbox(alice)).not.toContain(message.id);
  });

  it('ignores people who cannot see the channel', async () => {
    const secret = await alice.rpc.channels.create({
      workspaceId,
      name: 'secret',
      kind: 'private',
    });
    const message = await alice.rpc.messages.send({
      channelId: secret.id,
      body: `psst ${at(bob.id)}`,
    });
    expect(message.mentions).toEqual([]);
    expect(await inbox(bob, 'all')).not.toContain(message.id);
  });

  it('follows edits and deletions', async () => {
    const message = await alice.rpc.messages.send({
      channelId: general,
      body: `ping ${at(bob.id)}`,
    });
    const edited = await alice.rpc.messages.edit({
      messageId: message.id,
      body: `actually ${at(carol.id)}`,
    });
    expect(edited.mentions).toEqual([carol.id]);
    expect(await inbox(bob, 'all')).not.toContain(message.id);
    expect(await inbox(carol)).toContain(message.id);

    await alice.rpc.messages.delete({ messageId: message.id });
    expect(await inbox(carol, 'all')).not.toContain(message.id);
  });

  it('tracks what has been read', async () => {
    const message = await alice.rpc.messages.send({
      channelId: general,
      body: `review ${at(carol.id)}`,
    });
    await carol.rpc.mentions.markRead({ messageIds: [message.id] });
    expect(await inbox(carol)).not.toContain(message.id);
    expect(await carol.rpc.mentions.list({ workspaceId, status: 'all' })).toContainEqual({
      message: expect.objectContaining({ id: message.id }),
      readAt: expect.any(Date),
    });
  });

  it('drops mentions from channels the person can no longer see', async () => {
    const room = await alice.rpc.channels.create({ workspaceId, name: 'room', kind: 'private' });
    await alice.rpc.channels.addMember({ channelId: room.id, userId: carol.id });
    const message = await alice.rpc.messages.send({
      channelId: room.id,
      body: `${at(carol.id)} look`,
    });
    expect(await inbox(carol)).toContain(message.id);

    await carol.rpc.channels.leave({ channelId: room.id });
    expect(await inbox(carol, 'all')).not.toContain(message.id);
  });

  it('includes mentions in realtime events', async () => {
    const after = (await bob.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;
    await alice.rpc.messages.send({ channelId: general, body: `${at(bob.id)} live` });
    expect(await bob.rpc.events.list({ workspaceId, after })).toMatchObject([
      { type: 'message.created', data: { message: { mentions: [bob.id] } } },
    ]);
  });

  it('gives a bot an inbox it can read over MCP', async () => {
    const bot = await owner.rpc.bots.create({ workspaceId, name: 'Helper' });
    const { token } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
    const message = await alice.rpc.messages.send({
      channelId: general,
      body: `${at(bot.id)} summarize this`,
    });

    const mcp = await t.connectMcp(token);
    const result = await mcp.callTool({ name: 'mentions_list', arguments: { workspaceId } });
    expect(result.structuredContent).toMatchObject({
      result: [{ message: { id: message.id, body: expect.stringContaining('summarize') } }],
    });
    await mcp.close();
  });
});
