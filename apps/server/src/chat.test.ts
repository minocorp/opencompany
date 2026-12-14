import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness, nextEvent } from './testing/harness.ts';

describe('chat', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let alice: Awaited<ReturnType<typeof join>>;
  let bob: Awaited<ReturnType<typeof join>>;
  let workspaceId: string;
  let accounts = 0;

  async function join(role: 'admin' | 'member' = 'member') {
    const person = await t.signUp(`person${++accounts}@example.com`);
    const { token } = await owner.rpc.invitations.create({ workspaceId, role });
    await person.rpc.invitations.accept({ token });
    return { ...person, id: (await person.rpc.users.me()).id };
  }

  const channel = (name: string, kind: 'public' | 'private' = 'public') =>
    alice.rpc.channels.create({ workspaceId, name, kind });

  const head = async (viewer = owner) =>
    (await viewer.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;

  beforeAll(async () => {
    t = await createHarness();
    owner = await t.signUp('owner@example.com');
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    alice = await join();
    bob = await join();
  });

  describe('channels', () => {
    it('lets anyone read a public channel but only members post', async () => {
      const general = await channel('General');
      expect(general).toMatchObject({ name: 'general', kind: 'public', joined: true });
      const hello = await alice.rpc.messages.send({ channelId: general.id, body: 'hello' });

      expect(await bob.rpc.channels.list({ workspaceId })).toContainEqual({
        ...general,
        joined: false,
        lastMessageId: hello.id,
      });
      expect(await bob.rpc.messages.list({ channelId: general.id })).toMatchObject([
        { body: 'hello' },
      ]);
      await expect(
        bob.rpc.messages.send({ channelId: general.id, body: 'hi' }),
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });

      await bob.rpc.channels.join({ channelId: general.id });
      await expect(
        bob.rpc.messages.send({ channelId: general.id, body: 'hi' }),
      ).resolves.toMatchObject({
        authorId: bob.id,
      });
    });

    it('rejects duplicate names', async () => {
      await channel('random');
      await expect(channel('Random')).rejects.toMatchObject({ code: 'CONFLICT' });
    });

    it('hides private channels from everyone outside them', async () => {
      const secret = await channel('secret', 'private');
      await alice.rpc.messages.send({ channelId: secret.id, body: 'classified' });

      expect((await bob.rpc.channels.list({ workspaceId })).map(({ id }) => id)).not.toContain(
        secret.id,
      );
      await expect(bob.rpc.channels.get({ channelId: secret.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      await expect(bob.rpc.messages.list({ channelId: secret.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      await expect(bob.rpc.channels.join({ channelId: secret.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });

      await alice.rpc.channels.addMember({ channelId: secret.id, userId: bob.id });
      expect(await bob.rpc.messages.list({ channelId: secret.id })).toMatchObject([
        { body: 'classified' },
      ]);
    });

    it('stops accepting messages once archived', async () => {
      const old = await channel('old');
      await expect(bob.rpc.channels.archive({ channelId: old.id })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await alice.rpc.channels.archive({ channelId: old.id });
      await expect(
        alice.rpc.messages.send({ channelId: old.id, body: 'late' }),
      ).rejects.toMatchObject({
        code: 'CONFLICT',
      });
    });
  });

  describe('direct conversations', () => {
    it('reuses the same conversation for the same people', async () => {
      const first = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      const second = await bob.rpc.channels.openDirect({ workspaceId, userIds: [alice.id] });
      expect(second.id).toBe(first.id);
      expect(first).toMatchObject({ kind: 'direct', name: null });
      expect(first.participantIds.toSorted()).toEqual([alice.id, bob.id].toSorted());

      const group = await alice.rpc.channels.openDirect({
        workspaceId,
        userIds: [bob.id, (await owner.rpc.users.me()).id],
      });
      expect(group.id).not.toBe(first.id);
    });

    it('is private to its participants', async () => {
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      await alice.rpc.messages.send({ channelId: direct.id, body: 'just us' });
      await expect(owner.rpc.messages.list({ channelId: direct.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      await expect(alice.rpc.channels.leave({ channelId: direct.id })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    });

    it('only includes workspace members', async () => {
      const stranger = await t.signUp('stranger@example.com');
      const strangerId = (await stranger.rpc.users.me()).id;
      await expect(
        alice.rpc.channels.openDirect({ workspaceId, userIds: [strangerId] }),
      ).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });
  });

  describe('messages', () => {
    it('pages newest first', async () => {
      const busy = await channel('busy');
      for (const body of ['1', '2', '3', '4', '5'])
        await alice.rpc.messages.send({ channelId: busy.id, body });

      const page = await alice.rpc.messages.list({ channelId: busy.id, limit: 2 });
      expect(page.map(({ body }) => body)).toEqual(['5', '4']);
      const next = await alice.rpc.messages.list({
        channelId: busy.id,
        limit: 2,
        before: page.at(-1)!.id,
      });
      expect(next.map(({ body }) => body)).toEqual(['3', '2']);
    });

    it('keeps threads one level deep', async () => {
      const threads = await channel('threads');
      const root = await alice.rpc.messages.send({ channelId: threads.id, body: 'question' });
      const reply = await alice.rpc.messages.send({
        channelId: threads.id,
        body: 'answer',
        threadId: root.id,
      });

      expect(await alice.rpc.messages.get({ messageId: root.id })).toMatchObject({
        replyCount: 1,
        lastReplyAt: expect.any(Date),
        replierIds: [reply.authorId],
      });
      expect(await alice.rpc.messages.replies({ messageId: root.id })).toEqual([reply]);
      expect(
        (await alice.rpc.messages.list({ channelId: threads.id })).map(({ id }) => id),
      ).toEqual([root.id]);
      await expect(
        alice.rpc.messages.send({ channelId: threads.id, body: 'nested', threadId: reply.id }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('shows thread replies in the channel when asked', async () => {
      const room = await channel('also-in-channel');
      await bob.rpc.channels.join({ channelId: room.id });
      const root = await alice.rpc.messages.send({ channelId: room.id, body: '**Plan** for Q3' });
      await bob.rpc.messages.send({ channelId: room.id, threadId: root.id, body: 'quiet reply' });
      const loud = await bob.rpc.messages.send({
        channelId: room.id,
        threadId: root.id,
        body: 'everyone should see this',
        alsoInChannel: true,
      });

      expect(loud).toMatchObject({ alsoInChannel: true, threadPreview: '**Plan** for Q3' });
      expect(
        (await alice.rpc.messages.list({ channelId: room.id })).map(({ body }) => body),
      ).toEqual(['everyone should see this', '**Plan** for Q3']);
      expect(await alice.rpc.messages.replies({ messageId: root.id })).toHaveLength(2);
      const [listed] = (await alice.rpc.channels.list({ workspaceId })).filter(
        ({ id }) => id === room.id,
      );
      expect(listed).toMatchObject({ lastMessageId: loud.id, unreadCount: 1 });
      await expect(
        bob.rpc.messages.send({ channelId: room.id, body: 'no thread', alsoInChannel: true }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('lets only the author edit and the author or admins delete', async () => {
      const edits = await channel('edits');
      await bob.rpc.channels.join({ channelId: edits.id });
      const message = await alice.rpc.messages.send({ channelId: edits.id, body: 'draft' });

      await expect(
        bob.rpc.messages.edit({ messageId: message.id, body: 'hijack' }),
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      expect(await alice.rpc.messages.edit({ messageId: message.id, body: 'final' })).toMatchObject(
        {
          body: 'final',
          editedAt: expect.any(Date),
        },
      );

      await expect(bob.rpc.messages.delete({ messageId: message.id })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await owner.rpc.messages.delete({ messageId: message.id });
      expect(await alice.rpc.messages.get({ messageId: message.id })).toMatchObject({
        body: '',
        deletedAt: expect.any(Date),
      });
    });

    it('lets bots take part once they join', async () => {
      const bot = await owner.rpc.bots.create({ workspaceId, name: 'Helper' });
      const { token } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
      const asBot = t.client({ authorization: `Bearer ${token}` });
      const lobby = await channel('lobby');

      await asBot.channels.join({ channelId: lobby.id });
      expect(await asBot.messages.send({ channelId: lobby.id, body: 'beep' })).toMatchObject({
        authorId: bot.id,
      });
    });
  });

  describe('realtime', () => {
    it('delivers private messages only to channel members, with the message attached', async () => {
      const room = await channel('war-room', 'private');
      const after = await head(alice);
      const message = await alice.rpc.messages.send({ channelId: room.id, body: 'plan' });

      expect(await alice.rpc.events.list({ workspaceId, after })).toMatchObject([
        { type: 'message.created', data: { message: { id: message.id, body: 'plan' } } },
      ]);
      expect(await bob.rpc.events.list({ workspaceId, after })).toEqual([]);
    });

    it('streams public messages to everyone in the workspace', async () => {
      const town = await channel('town-hall');
      const stream = await bob.rpc.events.subscribe({ workspaceId, after: await head() });
      await alice.rpc.messages.send({ channelId: town.id, body: 'announcement' });
      expect((await nextEvent(stream)).value).toMatchObject({
        type: 'message.created',
        data: { message: { body: 'announcement' } },
      });
      await stream.return(undefined);
    });

    it('never replays the content of deleted messages', async () => {
      const log = await channel('log');
      const after = await head(alice);
      const message = await alice.rpc.messages.send({ channelId: log.id, body: 'oops, a secret' });
      await alice.rpc.messages.delete({ messageId: message.id });

      const events = await alice.rpc.events.list({ workspaceId, after });
      expect(events.map(({ type }) => type)).toEqual(['message.created', 'message.deleted']);
      expect(JSON.stringify(events)).not.toContain('secret');
    });

    it('drops channel access when someone leaves the workspace', async () => {
      const carol = await join();
      const room = await channel('inner-circle', 'private');
      await alice.rpc.channels.addMember({ channelId: room.id, userId: carol.id });
      await owner.rpc.members.remove({ workspaceId, userId: carol.id });

      const members = await alice.rpc.channels.members({ channelId: room.id });
      expect(members.map(({ userId }) => userId)).not.toContain(carol.id);
    });
  });
});
