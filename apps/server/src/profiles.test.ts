import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import type { Signal } from './live/live.ts';
import {
  createHarness,
  json,
  openRoom,
  origin,
  type Harness,
  type Member,
} from './testing/harness.ts';

describe('profiles, channel settings and presence', () => {
  let t: Harness;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let alice: Member;
  let bob: Member;
  let workspaceId: string;

  const join = () => t.join(owner, workspaceId);

  const room = (name: string, kind?: 'public' | 'private') =>
    openRoom({ workspaceId, creator: alice, joiner: bob }, name, kind);

  const memberOf = async (person: typeof alice, userId: string) =>
    (await person.rpc.members.list({ workspaceId })).find((member) => member.userId === userId);

  const image = (type = 'image/png') =>
    new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'me.png', { type });

  beforeAll(async () => {
    t = await createHarness();
    owner = await t.signUp('profiles-owner@example.com');
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Profiles', slug: 'profiles' })).id;
    [alice, bob] = [await join(), await join()];
  });

  describe('profile', () => {
    it('changes name and status, and tells every workspace', async () => {
      const after = (await alice.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;
      const me = await alice.rpc.users.updateProfile({
        name: 'Alice Kim',
        status: { emoji: '🌴', text: 'On vacation', expiresAt: null },
      });
      expect(me).toMatchObject({
        name: 'Alice Kim',
        status: { emoji: '🌴', text: 'On vacation', expiresAt: null },
      });
      expect(await memberOf(bob, alice.id)).toMatchObject({
        name: 'Alice Kim',
        status: { emoji: '🌴', text: 'On vacation' },
      });
      expect(await bob.rpc.events.list({ workspaceId, after })).toMatchObject([
        { type: 'member.updated', data: { userId: alice.id } },
      ]);

      expect((await alice.rpc.users.updateProfile({ status: null })).status).toBeNull();
    });

    it('takes names of up to 100 characters wherever a name is set', async () => {
      const person = await join();
      const long = 'n'.repeat(100);
      expect(await person.rpc.users.updateProfile({ name: long })).toMatchObject({ name: long });
      await expect(person.rpc.users.updateProfile({ name: `${long}n` })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
      expect((await t.fetch('/auth/guest', json({ name: long }))).status).toBe(201);
      const signUp = (name: string) =>
        t.fetch(
          '/auth/sign-up',
          json({ name, email: `${name.length}@example.com`, password: 'correct-horse-battery' }),
        );
      expect((await signUp(long)).status).toBe(201);
      expect((await signUp(`${long}n`)).status).toBe(400);
    });

    it('keeps a valid time zone', async () => {
      expect((await alice.rpc.users.updateProfile({ timeZone: 'Asia/Seoul' })).timeZone).toBe(
        'Asia/Seoul',
      );
      expect(await memberOf(bob, alice.id)).toMatchObject({ timeZone: 'Asia/Seoul' });
      await expect(alice.rpc.users.updateProfile({ timeZone: 'Mars/Base' })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    });

    it('hides a status once it expires', async () => {
      const expiresAt = new Date(Date.now() + 60_000);
      await bob.rpc.users.updateProfile({
        status: { emoji: null, text: 'In a meeting', expiresAt },
      });
      expect((await memberOf(alice, bob.id))?.status).toEqual({
        emoji: null,
        text: 'In a meeting',
        expiresAt,
      });

      vi.useFakeTimers({ now: Date.now() + 120_000, toFake: ['Date'] });
      try {
        expect((await memberOf(alice, bob.id))?.status).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('refuses empty or odd statuses', async () => {
      const bad = { code: 'BAD_REQUEST' };
      await expect(
        alice.rpc.users.updateProfile({ status: { emoji: null, text: ' ', expiresAt: null } }),
      ).rejects.toMatchObject(bad);
      await expect(
        alice.rpc.users.updateProfile({ status: { emoji: 'x', text: 'hi', expiresAt: null } }),
      ).rejects.toMatchObject(bad);
      await expect(
        alice.rpc.users.updateProfile({
          status: { emoji: '🕐', text: 'late', expiresAt: new Date(Date.now() - 1000) },
        }),
      ).rejects.toMatchObject(bad);
      await expect(alice.rpc.users.updateProfile({ name: '  ' })).rejects.toMatchObject(bad);
    });
  });

  describe('avatar', () => {
    it('serves the current avatar to signed-in people only', async () => {
      const first = await alice.rpc.users.setAvatar({ file: image() });
      expect((await memberOf(bob, alice.id))?.avatarId).toBe(first.avatarId);

      const url = `/avatars/${alice.id}/${first.avatarId}`;
      const response = await t.fetch(url, { headers: { cookie: bob.cookie } });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/png');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect((await t.fetch(url)).status).toBe(401);

      const second = await alice.rpc.users.setAvatar({ file: image('image/webp') });
      expect(second.avatarId).not.toBe(first.avatarId);
      expect((await t.fetch(url, { headers: { cookie: bob.cookie } })).status).toBe(404);

      expect((await alice.rpc.users.removeAvatar()).avatarId).toBeNull();
      const removed = `/avatars/${alice.id}/${second.avatarId}`;
      expect((await t.fetch(removed, { headers: { cookie: bob.cookie } })).status).toBe(404);
    });

    it('accepts images only', async () => {
      await expect(
        alice.rpc.users.setAvatar({ file: image('image/svg+xml') }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });
  });

  describe('workspace settings', () => {
    it('lets managers rename the workspace, move its address and set a logo', async () => {
      await expect(
        alice.rpc.workspaces.update({ workspaceId, name: 'Taken over' }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });

      const renamed = await owner.rpc.workspaces.update({
        workspaceId,
        name: 'Profiles Inc',
        slug: 'profiles-inc',
      });
      expect(renamed).toMatchObject({ name: 'Profiles Inc', slug: 'profiles-inc', role: 'owner' });
      expect(await alice.rpc.workspaces.list()).toMatchObject([
        { id: workspaceId, slug: 'profiles-inc', logoId: null },
      ]);

      await owner.rpc.workspaces.create({ name: 'Other', slug: 'other-place' });
      await expect(
        owner.rpc.workspaces.update({ workspaceId, slug: 'other-place' }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
      await expect(
        owner.rpc.workspaces.update({ workspaceId, slug: 'settings' }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

      const { logoId } = await owner.rpc.workspaces.setLogo({ workspaceId, file: image() });
      const url = `/avatars/workspaces/${workspaceId}/${logoId}`;
      expect((await t.fetch(url, { headers: { cookie: alice.cookie } })).status).toBe(200);
      const outsider = await t.signUp('outsider@example.com');
      expect((await t.fetch(url, { headers: { cookie: outsider.cookie } })).status).toBe(404);

      expect((await owner.rpc.workspaces.removeLogo({ workspaceId })).logoId).toBeNull();
      expect((await t.fetch(url, { headers: { cookie: alice.cookie } })).status).toBe(404);
    });
  });

  describe('channel settings', () => {
    it('lets members change the topic and the creator rename', async () => {
      const channelId = await room('settings');
      const after = (await bob.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;

      expect(await bob.rpc.channels.update({ channelId, topic: 'Weekly plans' })).toMatchObject({
        topic: 'Weekly plans',
      });
      await expect(bob.rpc.channels.update({ channelId, name: 'mine' })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      expect(await alice.rpc.channels.update({ channelId, name: 'Planning' })).toMatchObject({
        name: 'planning',
      });
      await room('taken');
      await expect(alice.rpc.channels.update({ channelId, name: 'taken' })).rejects.toMatchObject({
        code: 'CONFLICT',
      });

      const events = await bob.rpc.events.list({ workspaceId, after });
      expect(events.map(({ type }) => type)).toEqual([
        'channel.updated',
        'channel.updated',
        'channel.created',
        'channel.member_joined',
      ]);
    });

    it('has no settings for direct conversations', async () => {
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      await expect(
        alice.rpc.channels.update({ channelId: direct.id, topic: 'us' }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('mutes notifications except mentions', async () => {
      const device = 'https://push.example.com/muted-bob';
      await bob.rpc.notifications.subscribe({ endpoint: device, keys: { p256dh: 'k', auth: 'a' } });
      const pushed = () => t.pushed.filter((push) => push.endpoint === device);

      const channelId = await room('noisy');
      const root = await bob.rpc.messages.send({ channelId, body: 'thoughts?' });
      expect((await bob.rpc.channels.setMuted({ channelId, muted: true })).muted).toBe(true);

      await alice.rpc.messages.send({ channelId, threadId: root.id, body: 'reply' });
      await alice.rpc.messages.send({ channelId, threadId: root.id, body: `<@${bob.id}> you?` });
      await vi.waitFor(() => expect(pushed()).toHaveLength(1));
      expect(pushed()[0]!.payload.body).toContain('you?');

      await bob.rpc.channels.setMuted({ channelId, muted: false });
      await alice.rpc.messages.send({ channelId, threadId: root.id, body: 'and again' });
      await vi.waitFor(() => expect(pushed()).toHaveLength(2));
    });
  });

  describe('presence and typing', () => {
    type Stream = Awaited<ReturnType<typeof alice.rpc.events.subscribe>>;

    async function nextSignal<Type extends Signal['type']>(stream: Stream, type: Type) {
      for (;;) {
        const { value, done } = await stream.next();
        if (done) throw new Error('stream ended');
        if (value.type === type) return value as Extract<Signal, { type: Type }>;
      }
    }

    it('shows who is online across instances', async () => {
      const aliceStream = await alice.rpc.events.subscribe({ workspaceId });
      expect(await nextSignal(aliceStream, 'presence')).toEqual({
        type: 'presence',
        data: { online: [alice.id] },
      });

      const other = await t.startInstance();
      const bobStream = await other
        .client({ cookie: bob.cookie, origin })
        .events.subscribe({ workspaceId });
      expect((await nextSignal(bobStream, 'presence')).data.online.sort()).toEqual(
        [alice.id, bob.id].sort(),
      );
      expect((await nextSignal(aliceStream, 'presence')).data.online.sort()).toEqual(
        [alice.id, bob.id].sort(),
      );

      await bobStream.return(undefined);
      expect(await nextSignal(aliceStream, 'presence')).toEqual({
        type: 'presence',
        data: { online: [alice.id] },
      });
      await aliceStream.return(undefined);
      await other.lifecycle.shutdown();
    });

    it('tells channel members who is typing', async () => {
      const outsider = await join();
      const secret = await room('secret-typing', 'private');
      await alice.rpc.channels.addMember({ channelId: secret, userId: bob.id });

      const bobStream = await bob.rpc.events.subscribe({ workspaceId });
      const outsiderStream = await outsider.rpc.events.subscribe({ workspaceId });
      await nextSignal(bobStream, 'presence');
      await nextSignal(outsiderStream, 'presence');

      await alice.rpc.channels.typing({ channelId: secret });
      expect(await nextSignal(bobStream, 'typing')).toEqual({
        type: 'typing',
        data: { channelId: secret, threadId: null, userId: alice.id, status: null },
      });

      const general = await room('general-typing');
      await outsider.rpc.channels.join({ channelId: general });
      await alice.rpc.channels.typing({ channelId: general });
      expect((await nextSignal(outsiderStream, 'typing')).data.channelId).toBe(general);

      await bobStream.return(undefined);
      await outsiderStream.return(undefined);
    });

    it('refuses typing where you cannot post', async () => {
      const channelId = await room('typing-closed');
      await alice.rpc.channels.archive({ channelId });
      await expect(bob.rpc.channels.typing({ channelId })).rejects.toMatchObject({
        code: 'CONFLICT',
      });
    });
  });

  describe('file cleanup', () => {
    it('removes uploads never sent and files of deleted messages', async () => {
      const channelId = await room('cleanup');
      const upload = () =>
        alice.rpc.files.upload({
          workspaceId,
          file: new File(['x'], 'x.txt', { type: 'text/plain' }),
        });
      const [unsent, kept, gone] = [await upload(), await upload(), await upload()];
      await alice.rpc.messages.send({ channelId, body: 'keep', fileIds: [kept.id] });
      const doomed = await alice.rpc.messages.send({ channelId, body: 'drop', fileIds: [gone.id] });
      await alice.rpc.messages.delete({ messageId: doomed.id });

      const status = async (id: string) =>
        (await t.fetch(`/files/${id}`, { headers: { cookie: alice.cookie } })).status;

      expect(await t.janitor.sweep()).toBe(1);
      expect(await status(unsent.id)).toBe(200);

      expect(await t.janitor.sweep(new Date(Date.now() + 25 * 60 * 60 * 1000))).toBe(1);
      expect(await status(unsent.id)).toBe(404);
      expect(await status(kept.id)).toBe(200);
    });
  });
});
