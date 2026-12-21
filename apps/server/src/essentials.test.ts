import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { createHarness, openRoom, type Harness, type Member } from './testing/harness.ts';

describe('chat essentials', () => {
  let t: Harness;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let alice: Member;
  let bob: Member;
  let workspaceId: string;

  const join = () => t.join(owner, workspaceId);

  const room = (name: string, kind?: 'public' | 'private') =>
    openRoom({ workspaceId, creator: alice, joiner: bob }, name, kind);

  const upload = (person: typeof alice, file: File) =>
    person.rpc.files.upload({ workspaceId, file });

  const png = () =>
    new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3])], 'shot.png', { type: 'image/png' });

  beforeAll(async () => {
    t = await createHarness();
    owner = await t.signUp('essentials-owner@example.com');
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Essentials', slug: 'essentials' }))
      .id;
    [alice, bob] = [await join(), await join()];
  });

  describe('reactions', () => {
    it('groups reactions by emoji in the order they were first used', async () => {
      const channelId = await room('reactions');
      const { id: messageId } = await alice.rpc.messages.send({ channelId, body: 'ship it' });
      await alice.rpc.reactions.add({ messageId, emoji: '🚀' });
      await bob.rpc.reactions.add({ messageId, emoji: '👍' });
      await bob.rpc.reactions.add({ messageId, emoji: '🚀' });
      const message = await bob.rpc.reactions.add({ messageId, emoji: '🚀' });
      expect(message.reactions).toEqual([
        { emoji: '🚀', userIds: [alice.id, bob.id] },
        { emoji: '👍', userIds: [bob.id] },
      ]);
      const removed = await bob.rpc.reactions.remove({ messageId, emoji: '🚀' });
      expect(removed.reactions).toEqual([
        { emoji: '🚀', userIds: [alice.id] },
        { emoji: '👍', userIds: [bob.id] },
      ]);
    });

    it('accepts emoji only', async () => {
      const channelId = await room('emoji-only');
      const { id: messageId } = await alice.rpc.messages.send({ channelId, body: 'x' });
      await expect(alice.rpc.reactions.add({ messageId, emoji: 'lol' })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
      await expect(alice.rpc.reactions.add({ messageId, emoji: '👍👍' })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
      expect((await alice.rpc.reactions.add({ messageId, emoji: '👩🏽‍💻' })).reactions).toHaveLength(1);
    });

    it('announces each new reaction once', async () => {
      const channelId = await room('reaction-events');
      const { id: messageId } = await alice.rpc.messages.send({ channelId, body: 'x' });
      await bob.rpc.reactions.add({ messageId, emoji: '🎉' });
      await bob.rpc.reactions.add({ messageId, emoji: '🎉' });
      const events = await alice.rpc.events.list({ workspaceId, limit: 500 });
      const added = events.filter(
        (event) => event.type === 'reaction.added' && event.data.message.id === messageId,
      );
      expect(added).toMatchObject([
        { data: { emoji: '🎉', message: { reactions: [{ emoji: '🎉' }] } } },
      ]);
      expect(
        events.some(
          (event) => event.type === 'message.updated' && event.data.message.id === messageId,
        ),
      ).toBe(false);
    });
  });

  describe('search', () => {
    it('finds messages containing every word, in channels the viewer can see', async () => {
      const open = await room('search-open');
      const hidden = await room('search-hidden', 'private');
      await alice.rpc.messages.send({ channelId: open, body: '오늘 회의록 정리했어요' });
      await alice.rpc.messages.send({ channelId: open, body: 'Quarterly ROADMAP review' });
      await alice.rpc.messages.send({ channelId: hidden, body: '비밀 회의록' });

      const korean = await bob.rpc.search.messages({ workspaceId, query: '회의록' });
      expect(korean.map(({ body }) => body)).toEqual(['오늘 회의록 정리했어요']);

      const words = await bob.rpc.search.messages({ workspaceId, query: 'roadmap quarterly' });
      expect(words.map(({ body }) => body)).toEqual(['Quarterly ROADMAP review']);

      const own = await alice.rpc.search.messages({ workspaceId, query: '회의록' });
      expect(own.map(({ body }) => body)).toEqual(['비밀 회의록', '오늘 회의록 정리했어요']);
    });

    it('treats wildcards as plain text', async () => {
      const channelId = await room('search-literal');
      await alice.rpc.messages.send({ channelId, body: '100% done' });
      await alice.rpc.messages.send({ channelId, body: '100 done' });
      const found = await bob.rpc.search.messages({ workspaceId, query: '100%', channelId });
      expect(found.map(({ body }) => body)).toEqual(['100% done']);
    });
  });

  describe('files', () => {
    it('attaches uploaded files to a message', async () => {
      const channelId = await room('files');
      const file = await upload(alice, png());
      expect(file).toMatchObject({ name: 'shot.png', contentType: 'image/png', size: 7 });

      const message = await alice.rpc.messages.send({ channelId, fileIds: [file.id] });
      expect(message).toMatchObject({ body: '', attachments: [{ id: file.id, name: 'shot.png' }] });

      const response = await t.fetch(`/files/${file.id}/shot.png`, {
        headers: { cookie: bob.cookie },
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/png');
      expect(response.headers.get('content-disposition')).toBe("inline; filename*=UTF-8''shot.png");
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(new Uint8Array(await response.arrayBuffer())).toHaveLength(7);
    });

    it('serves parts of a file so videos can seek', async () => {
      const file = await upload(alice, png());
      const part = (range: string) =>
        t.fetch(`/files/${file.id}`, { headers: { cookie: alice.cookie, range } });

      const middle = await part('bytes=2-4');
      expect(middle.status).toBe(206);
      expect(middle.headers.get('content-range')).toBe('bytes 2-4/7');
      expect(new Uint8Array(await middle.arrayBuffer())).toHaveLength(3);

      const tail = await part('bytes=-2');
      expect(tail.headers.get('content-range')).toBe('bytes 5-6/7');

      expect((await part('bytes=9-')).status).toBe(416);
    });

    it('downloads anything that could run in the page instead of showing it', async () => {
      const file = await upload(
        alice,
        new File(['<script>alert(1)</script>'], 'x.html', { type: 'text/html' }),
      );
      const response = await t.fetch(`/files/${file.id}`, { headers: { cookie: alice.cookie } });
      expect(response.headers.get('content-disposition')).toMatch(/^attachment;/);
      expect(response.headers.get('content-security-policy')).toContain('sandbox');
    });

    it('shows files only to people who can see the message', async () => {
      const hidden = await room('files-hidden', 'private');
      const file = await upload(alice, png());
      const stranger = await t.signUp('files-stranger@example.com');
      const get = (cookie: string) => t.fetch(`/files/${file.id}`, { headers: { cookie } });

      expect((await get(bob.cookie)).status).toBe(404);
      expect((await get(alice.cookie)).status).toBe(200);

      await alice.rpc.messages.send({ channelId: hidden, fileIds: [file.id] });
      expect((await get(bob.cookie)).status).toBe(404);
      expect((await get(stranger.cookie)).status).toBe(404);
      expect((await t.fetch(`/files/${file.id}`)).status).toBe(401);
    });

    it('attaches only your own unused uploads', async () => {
      const channelId = await room('files-owner');
      const file = await upload(alice, png());
      await expect(bob.rpc.messages.send({ channelId, fileIds: [file.id] })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
      await alice.rpc.messages.send({ channelId, fileIds: [file.id] });
      await expect(
        alice.rpc.messages.send({ channelId, fileIds: [file.id] }),
      ).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    });

    it('hides attachments of deleted messages', async () => {
      const channelId = await room('files-deleted');
      const file = await upload(alice, png());
      const { id } = await alice.rpc.messages.send({ channelId, fileIds: [file.id] });
      await alice.rpc.messages.delete({ messageId: id });
      expect((await bob.rpc.messages.get({ messageId: id })).attachments).toEqual([]);
      const response = await t.fetch(`/files/${file.id}`, { headers: { cookie: alice.cookie } });
      expect(response.status).toBe(404);
    });

    it('rejects empty messages and files over the limit', async () => {
      const channelId = await room('files-limits');
      await expect(alice.rpc.messages.send({ channelId, body: '  ' })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
      const big = new File([new Uint8Array(2 * 1024 * 1024)], 'big.bin');
      await expect(upload(alice, big)).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
    });
  });

  describe('push notifications', () => {
    const subscribe = (person: typeof alice, endpoint: string) =>
      person.rpc.notifications.subscribe({ endpoint, keys: { p256dh: 'BKey', auth: 'secret' } });

    const pushedTo = (endpoint: string) =>
      t.pushed.filter((push) => push.endpoint === endpoint).map(({ payload }) => payload);

    it('notifies people who are mentioned, messaged directly, or in the thread', async () => {
      const aliceDevice = 'https://push.example.com/alice';
      const bobDevice = 'https://push.example.com/bob';
      await subscribe(alice, aliceDevice);
      await subscribe(bob, bobDevice);
      const channelId = await room('push');

      await alice.rpc.messages.send({ channelId, body: 'no one is called' });
      const root = await alice.rpc.messages.send({ channelId, body: `hey <@${bob.id}> **look**` });
      await vi.waitFor(() => expect(pushedTo(bobDevice)).toHaveLength(1));
      const { count: unread } = await bob.rpc.inbox.unreadCount({ workspaceId });
      expect(unread).toBeGreaterThan(0);
      expect(pushedTo(bobDevice)[0]).toEqual({
        title: '#push',
        body: `${alice.name}: hey @${bob.name} look`,
        url: `/essentials/c/${channelId}`,
        tag: channelId,
        event: {
          type: 'message',
          workspaceId,
          channelId,
          threadId: null,
          messageId: root.id,
          author: { id: alice.id, name: alice.name },
          channel: { name: 'push', kind: 'public' },
          preview: `hey @${bob.name} look`,
        },
        badge: unread,
      });

      await bob.rpc.messages.send({ channelId, threadId: root.id, body: 'on it' });
      await vi.waitFor(() => expect(pushedTo(aliceDevice)).toHaveLength(1));
      expect(pushedTo(aliceDevice)[0]).toMatchObject({
        title: 'Thread in #push',
        url: `/essentials/c/${channelId}?thread=${root.id}`,
      });

      await bob.rpc.inbox.markRead({ workspaceId });
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      await alice.rpc.messages.send({ channelId: direct.id, body: 'psst' });
      await vi.waitFor(() => expect(pushedTo(bobDevice)).toHaveLength(2));
      expect(pushedTo(bobDevice)[1]).toMatchObject({
        title: alice.name,
        body: 'psst',
        event: { type: 'message', channel: { name: null, kind: 'direct' } },
        badge: 0,
      });
      expect(pushedTo(aliceDevice)).toHaveLength(1);
    });

    it('stops notifying a browser after unsubscribing', async () => {
      const device = 'https://push.example.com/alice-old';
      await subscribe(alice, device);
      await alice.rpc.notifications.unsubscribe({ endpoint: device });
      const channelId = await room('push-off');
      await bob.rpc.messages.send({ channelId, body: `<@${alice.id}>` });
      const sentinel = 'https://push.example.com/sentinel';
      await subscribe(bob, sentinel);
      await alice.rpc.messages.send({ channelId, body: `<@${bob.id}>` });
      await vi.waitFor(() => expect(pushedTo(sentinel)).toHaveLength(1));
      expect(pushedTo(device)).toEqual([]);
    });

    it('gives every browser the same server key', async () => {
      const [first, second] = await Promise.all([
        alice.rpc.notifications.pushKey(),
        bob.rpc.notifications.pushKey(),
      ]);
      expect(first.publicKey).toMatch(/^[\w-]{80,}$/);
      expect(second).toEqual(first);
    });
  });
});
