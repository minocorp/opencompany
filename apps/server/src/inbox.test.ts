import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness, type Harness, type Member } from './testing/harness.ts';

describe('inbox', () => {
  let t: Harness;
  let owner: Member;
  let alice: Member;
  let bob: Member;
  let workspaceId: string;

  const join = () => t.join(owner, workspaceId);

  const unread = async (person: typeof alice) => {
    await t.inbox.idle();
    return person.rpc.inbox.list({ workspaceId });
  };

  beforeAll(async () => {
    t = await createHarness();
    const founder = await t.signUp('owner@example.com');
    owner = { ...founder, ...(await founder.rpc.users.me()) };
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    alice = await join();
    bob = await join();
  });

  it('collects mentions and replies in threads you are part of', async () => {
    const room = await alice.rpc.channels.create({ workspaceId, name: 'inbox-room' });
    await bob.rpc.channels.join({ channelId: room.id });
    const root = await alice.rpc.messages.send({ channelId: room.id, body: 'Launch plan' });
    await alice.rpc.messages.send({ channelId: room.id, body: 'no one in particular' });
    const mention = await bob.rpc.messages.send({
      channelId: room.id,
      body: `<@${alice.id}> can you check?`,
    });
    const reply = await bob.rpc.messages.send({
      channelId: room.id,
      threadId: root.id,
      body: 'Looks good',
    });

    expect(await unread(alice)).toMatchObject([
      { reason: 'reply', actorId: bob.id, message: { id: reply.id } },
      { reason: 'mention', actorId: bob.id, message: { id: mention.id } },
    ]);
    expect(await alice.rpc.inbox.unreadCount({ workspaceId })).toEqual({ count: 2 });
    expect(await unread(bob)).toEqual([]);
  });

  it('collects assigned issues and comments on them', async () => {
    const team = await owner.rpc.teams.create({ workspaceId, name: 'Engineering', key: 'ENG' });
    const issue = await owner.rpc.issues.create({
      teamId: team.id,
      title: 'Fix login',
      assigneeId: bob.id,
    });
    const comment = await alice.rpc.messages.send({
      channelId: issue.channelId,
      body: 'I can reproduce it',
    });

    expect(await unread(bob)).toMatchObject([
      { reason: 'comment', actorId: alice.id, message: { id: comment.id } },
      { reason: 'assigned', actorId: owner.id, issue: { id: issue.id, identifier: 'ENG-1' } },
    ]);
  });

  it('tells people they were mentioned in a page once', async () => {
    const page = await alice.rpc.documents.create({
      workspaceId,
      title: 'Roadmap',
      markdown: `Owner: <@${bob.id}>`,
    });
    await alice.rpc.documents.write({
      documentId: page.id,
      markdown: `Owner: <@${bob.id}>, reviewer: <@${owner.id}>`,
      mode: 'replace',
    });
    await t.collaboration.settle(page.id);

    const pageMentions = async (person: typeof alice) =>
      (await unread(person)).filter(({ reason }) => reason === 'page_mention');
    expect(await pageMentions(bob)).toMatchObject([
      { actorId: alice.id, document: { id: page.id, title: 'Roadmap' } },
    ]);
    expect(await pageMentions(owner)).toMatchObject([{ document: { id: page.id } }]);
    expect(await pageMentions(alice)).toEqual([]);
  });

  it('marks notifications read one by one, by reading the channel, or all at once', async () => {
    const [first, second] = await unread(alice);
    await alice.rpc.inbox.markRead({ workspaceId, notificationIds: [first!.id] });
    expect((await unread(alice)).map(({ id }) => id)).toEqual([second!.id]);

    await alice.rpc.channels.markRead({ channelId: second!.message!.channelId });
    expect(await unread(alice)).toEqual([]);

    expect((await unread(bob)).length).toBeGreaterThan(0);
    await bob.rpc.inbox.markRead({ workspaceId });
    expect(await unread(bob)).toEqual([]);
    expect(await bob.rpc.inbox.list({ workspaceId, status: 'all' })).not.toEqual([]);
  });

  it('stops counting a notification once its message is deleted', async () => {
    const room = await alice.rpc.channels.create({ workspaceId, name: 'inbox-deleted' });
    await bob.rpc.channels.join({ channelId: room.id });
    await t.inbox.idle();
    const { count } = await bob.rpc.inbox.unreadCount({ workspaceId });
    const message = await alice.rpc.messages.send({
      channelId: room.id,
      body: `<@${bob.id}> take a look`,
    });
    await t.inbox.idle();
    expect(await bob.rpc.inbox.unreadCount({ workspaceId })).toEqual({ count: count + 1 });

    await alice.rpc.messages.delete({ messageId: message.id });
    expect((await unread(bob)).map((item) => item.message?.id)).not.toContain(message.id);
    expect(await bob.rpc.inbox.unreadCount({ workspaceId })).toEqual({ count });
  });

  it('skips direct messages, which have their own unread state', async () => {
    const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
    await alice.rpc.messages.send({ channelId: direct.id, body: `<@${bob.id}> hi` });
    expect(await unread(bob)).toEqual([]);
  });
});
