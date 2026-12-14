import { randomBytes, randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness } from './testing/harness.ts';

function uuidv7(time = Date.now()) {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(time, 0, 6);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

describe('read state', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let alice: Awaited<ReturnType<typeof join>>;
  let bob: Awaited<ReturnType<typeof join>>;
  let workspaceId: string;
  let accounts = 0;

  async function join() {
    const person = await t.signUp(`person${++accounts}@example.com`);
    const { token } = await owner.rpc.invitations.create({ workspaceId });
    await person.rpc.invitations.accept({ token });
    return { ...person, id: (await person.rpc.users.me()).id };
  }

  async function room(name: string) {
    const created = await alice.rpc.channels.create({ workspaceId, name });
    await bob.rpc.channels.join({ channelId: created.id });
    return created.id;
  }

  const state = async (person: typeof bob, channelId: string) => {
    const { lastReadMessageId, unreadCount, mentionCount } = await person.rpc.channels.get({
      channelId,
    });
    return { lastReadMessageId, unreadCount, mentionCount };
  };

  const head = async (viewer: typeof bob) =>
    (await viewer.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;

  beforeAll(async () => {
    t = await createHarness();
    owner = await t.signUp('owner@example.com');
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    [alice, bob] = [await join(), await join()];
  });

  describe('client message ids', () => {
    it('uses the id the client chose', async () => {
      const channelId = await room('client-ids');
      const id = uuidv7();
      expect(await alice.rpc.messages.send({ id, channelId, body: 'hi' })).toMatchObject({ id });
    });

    it('treats a retry as the same message', async () => {
      const channelId = await room('retries');
      const id = uuidv7();
      const after = await head(alice);
      const first = await alice.rpc.messages.send({ id, channelId, body: 'once' });
      const again = await alice.rpc.messages.send({ id, channelId, body: 'once' });
      expect(again).toEqual(first);
      expect(await alice.rpc.messages.list({ channelId })).toHaveLength(1);
      expect(await alice.rpc.events.list({ workspaceId, after })).toMatchObject([
        { type: 'message.created' },
      ]);
    });

    it('settles concurrent retries on one message', async () => {
      const channelId = await room('concurrent');
      const id = uuidv7();
      const sent = await Promise.all(
        Array.from({ length: 5 }, () => alice.rpc.messages.send({ id, channelId, body: 'race' })),
      );
      expect(new Set(sent.map((message) => message.id))).toEqual(new Set([id]));
      expect(await alice.rpc.messages.list({ channelId })).toHaveLength(1);
    });

    it('refuses an id someone else already used', async () => {
      const channelId = await room('taken');
      const id = uuidv7();
      await alice.rpc.messages.send({ id, channelId, body: 'mine' });
      await expect(bob.rpc.messages.send({ id, channelId, body: 'theirs' })).rejects.toMatchObject({
        code: 'CONFLICT',
      });
    });

    it('refuses ids that are not time ordered or far from now', async () => {
      const channelId = await room('bad-ids');
      for (const id of [
        randomUUID(),
        uuidv7(Date.now() - 60 * 60 * 1000),
        uuidv7(Date.now() + 60 * 60 * 1000),
      ]) {
        await expect(alice.rpc.messages.send({ id, channelId, body: 'x' })).rejects.toMatchObject({
          code: 'BAD_REQUEST',
        });
      }
    });
  });

  describe('unread counts', () => {
    it('counts messages from others after the last one read', async () => {
      const channelId = await room('counting');
      const first = await alice.rpc.messages.send({ channelId, body: 'one' });
      await alice.rpc.messages.send({ channelId, body: 'two' });
      const third = await alice.rpc.messages.send({ channelId, body: 'three' });
      await alice.rpc.messages.send({ channelId, threadId: first.id, body: 'reply' });
      const deleted = await alice.rpc.messages.send({ channelId, body: 'oops' });
      await alice.rpc.messages.delete({ messageId: deleted.id });

      expect(await state(bob, channelId)).toEqual({
        lastReadMessageId: null,
        unreadCount: 3,
        mentionCount: 0,
      });
      expect(await state(alice, channelId)).toMatchObject({
        lastReadMessageId: deleted.id,
        unreadCount: 0,
      });

      await bob.rpc.channels.markRead({ channelId, messageId: first.id });
      expect(await state(bob, channelId)).toMatchObject({
        lastReadMessageId: first.id,
        unreadCount: 2,
      });

      await bob.rpc.channels.markRead({ channelId, messageId: third.id });
      await bob.rpc.channels.markRead({ channelId, messageId: first.id });
      expect(await state(bob, channelId)).toMatchObject({
        lastReadMessageId: third.id,
        unreadCount: 0,
      });
    });

    it('marks a channel unread again from a message', async () => {
      const channelId = await room('unread-again');
      const first = await alice.rpc.messages.send({ channelId, body: 'one' });
      const second = await alice.rpc.messages.send({ channelId, body: `<@${bob.id}> two` });
      await alice.rpc.messages.send({ channelId, body: 'three' });
      await bob.rpc.channels.markRead({ channelId });
      expect(await state(bob, channelId)).toMatchObject({ unreadCount: 0, mentionCount: 0 });

      await bob.rpc.channels.markUnread({ channelId, messageId: second.id });
      expect(await state(bob, channelId)).toEqual({
        lastReadMessageId: first.id,
        unreadCount: 2,
        mentionCount: 1,
      });

      await bob.rpc.channels.markUnread({ channelId, messageId: first.id });
      expect(await state(bob, channelId)).toMatchObject({
        lastReadMessageId: null,
        unreadCount: 3,
      });
      await bob.rpc.channels.markRead({ channelId });
    });

    it('moves your read position when you post', async () => {
      const channelId = await room('posting');
      await alice.rpc.messages.send({ channelId, body: 'question?' });
      const answer = await bob.rpc.messages.send({ channelId, body: 'answer' });
      expect(await state(bob, channelId)).toMatchObject({
        lastReadMessageId: answer.id,
        unreadCount: 0,
      });
    });

    it('stops counting at a hundred', async () => {
      const channelId = await room('busy');
      for (let index = 0; index < 101; index++) {
        await alice.rpc.messages.send({ channelId, body: `${index}` });
      }
      expect(await state(bob, channelId)).toMatchObject({ unreadCount: 100 });
    });

    it('counts unread mentions and clears them when the channel is read', async () => {
      const channelId = await room('mentions');
      const root = await alice.rpc.messages.send({ channelId, body: `<@${bob.id}> look` });
      const reply = await alice.rpc.messages.send({
        channelId,
        threadId: root.id,
        body: `<@${bob.id}> and here`,
      });
      expect(await state(bob, channelId)).toMatchObject({ unreadCount: 1, mentionCount: 2 });

      await bob.rpc.channels.markRead({ channelId, messageId: root.id });
      expect(await state(bob, channelId)).toMatchObject({ unreadCount: 0, mentionCount: 1 });
      expect(
        (await bob.rpc.mentions.list({ workspaceId })).map(({ message }) => message.id),
      ).toEqual([reply.id]);
    });

    it('shows mentions but no unread count in public channels you have not joined', async () => {
      const lobby = await alice.rpc.channels.create({ workspaceId, name: 'lobby' });
      const message = await alice.rpc.messages.send({
        channelId: lobby.id,
        body: `<@${bob.id}> join us`,
      });
      expect(await state(bob, lobby.id)).toEqual({
        lastReadMessageId: null,
        unreadCount: 0,
        mentionCount: 1,
      });
      await expect(
        bob.rpc.channels.markRead({ channelId: lobby.id, messageId: message.id }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    });

    it('reads everything when no message is given', async () => {
      const channelId = await room('read-all');
      await bob.rpc.channels.markRead({ channelId });
      const first = await alice.rpc.messages.send({ channelId, body: `<@${bob.id}> one` });
      const last = await alice.rpc.messages.send({ channelId, body: 'two' });
      await alice.rpc.messages.send({ channelId, threadId: first.id, body: 'in a thread' });
      expect(await state(bob, channelId)).toMatchObject({ unreadCount: 2, mentionCount: 1 });

      await bob.rpc.channels.markRead({ channelId });
      expect(await state(bob, channelId)).toEqual({
        lastReadMessageId: last.id,
        unreadCount: 0,
        mentionCount: 0,
      });
    });

    it('refuses a message from another channel', async () => {
      const [here, there] = [await room('here'), await room('there')];
      const elsewhere = await alice.rpc.messages.send({ channelId: there, body: 'hi' });
      await expect(
        bob.rpc.channels.markRead({ channelId: here, messageId: elsewhere.id }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
  });

  describe('events', () => {
    it('tells only the reader that a channel was read', async () => {
      const channelId = await room('synced');
      const message = await alice.rpc.messages.send({ channelId, body: 'hello' });
      const [bobAfter, aliceAfter] = [await head(bob), await head(alice)];

      await bob.rpc.channels.markRead({ channelId, messageId: message.id });
      await bob.rpc.channels.markRead({ channelId, messageId: message.id });
      expect(await bob.rpc.events.list({ workspaceId, after: bobAfter })).toMatchObject([
        { type: 'channel.read', actorId: bob.id, data: { channelId, messageId: message.id } },
      ]);
      expect(await alice.rpc.events.list({ workspaceId, after: aliceAfter })).toEqual([]);
    });

    it('tells only the reader that mentions were read', async () => {
      const channelId = await room('inbox');
      const message = await alice.rpc.messages.send({ channelId, body: `<@${bob.id}> hey` });
      await t.inbox.idle();
      const [bobAfter, aliceAfter] = [await head(bob), await head(alice)];

      await bob.rpc.mentions.markRead({ messageIds: [message.id] });
      await bob.rpc.mentions.markRead({ messageIds: [message.id] });
      expect(await bob.rpc.events.list({ workspaceId, after: bobAfter })).toMatchObject([
        { type: 'mention.read', data: { messageIds: [message.id] } },
        { type: 'notification.read' },
      ]);
      const unread = await bob.rpc.inbox.list({ workspaceId });
      expect(unread.map((item) => item.message?.id)).not.toContain(message.id);
      expect(await alice.rpc.events.list({ workspaceId, after: aliceAfter })).toEqual([]);
    });
  });
});
