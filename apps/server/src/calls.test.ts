import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { eventSequences } from '@opencompany/db/schema';
import { createHarness, origin, type Harness, type Member } from './testing/harness.ts';
import type { MediaEvent } from './modules/calls/media.ts';

describe('calls', () => {
  let t: Harness;
  let alice: Member;
  let bob: Member;
  let carol: Member;
  let workspaceId: string;

  const join = () => t.join(alice, workspaceId);

  const webhook = (event: MediaEvent, authorization = 'signed') =>
    t.fetch('/livekit/webhook', {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/webhook+json' },
      body: JSON.stringify(event),
    });

  async function signInAsGuest(name: string) {
    const response = await t.fetch('/auth/guest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: origin },
      body: JSON.stringify({ name }),
    });
    const cookie = response.headers.get('set-cookie')!.split(';')[0]!;
    return t.client({ cookie, origin: origin });
  }

  beforeAll(async () => {
    t = await createHarness();
    const founder = await t.signUp('calls-owner@example.com');
    workspaceId = (await founder.rpc.workspaces.create({ name: 'Acme', slug: 'acme-calls' })).id;
    alice = { ...founder, ...(await founder.rpc.users.me()) };
    [bob, carol] = [await join(), await join()];
  });

  describe('in a channel', () => {
    it('keeps one call per channel and shows it as a card', async () => {
      const general = await alice.rpc.channels.create({ workspaceId, name: 'standup' });
      await bob.rpc.channels.join({ channelId: general.id });

      const call = await alice.rpc.calls.start({ channelId: general.id });
      expect(call).toMatchObject({ channelId: general.id, startedBy: alice.id, endedAt: null });
      expect(t.media.rooms.has(call.id)).toBe(true);
      expect(await bob.rpc.calls.start({ channelId: general.id })).toMatchObject({ id: call.id });

      const [card] = await bob.rpc.messages.list({ channelId: general.id });
      expect(card).toMatchObject({
        authorId: alice.id,
        call: { id: call.id, endedAt: null, participantIds: [] },
      });
      expect(await bob.rpc.calls.active({ workspaceId })).toMatchObject([{ id: call.id }]);
    });

    it('tracks who is in the call from the media server', async () => {
      const channel = await alice.rpc.channels.create({ workspaceId, name: 'sync' });
      await bob.rpc.channels.join({ channelId: channel.id });
      const call = await alice.rpc.calls.start({ channelId: channel.id });

      expect(await bob.rpc.calls.join({ callId: call.id })).toEqual({
        url: expect.any(String),
        token: `${call.id}:${bob.id}`,
      });
      expect((await webhook({ type: 'joined', callId: call.id, userId: alice.id })).status).toBe(
        204,
      );
      await webhook({ type: 'joined', callId: call.id, userId: bob.id });
      await webhook({ type: 'left', callId: call.id, userId: alice.id });

      expect(await bob.rpc.calls.get({ callId: call.id })).toMatchObject({
        participants: [
          { userId: alice.id, present: false, guest: false },
          { userId: bob.id, present: true },
        ],
      });
      const [card] = await alice.rpc.messages.list({ channelId: channel.id });
      expect(card!.call).toMatchObject({
        participantIds: [alice.id, bob.id],
        presentIds: [bob.id],
      });

      await webhook({ type: 'finished', callId: call.id });
      expect(await alice.rpc.calls.get({ callId: call.id })).toMatchObject({
        endedAt: expect.any(Date),
        participants: [{ present: false }, { present: false }],
      });
      await expect(bob.rpc.calls.join({ callId: call.id })).rejects.toMatchObject({
        code: 'CONFLICT',
      });
      expect(await alice.rpc.calls.active({ workspaceId })).not.toContainEqual(
        expect.objectContaining({ id: call.id }),
      );
      expect((await alice.rpc.calls.start({ channelId: channel.id })).id).not.toBe(call.id);
    });

    it('keeps call chat apart from the channel', async () => {
      const channel = await alice.rpc.channels.create({ workspaceId, name: 'chatty' });
      const call = await alice.rpc.calls.start({ channelId: channel.id });

      await alice.rpc.calls.send({ callId: call.id, body: 'Can you hear me?' });
      expect(await alice.rpc.calls.messages({ callId: call.id })).toMatchObject([
        { authorId: alice.id, body: 'Can you hear me?' },
      ]);
      expect(t.media.notifications).toContainEqual({ callId: call.id, topic: 'chat' });
      const [card] = await alice.rpc.messages.list({ channelId: channel.id });
      expect(card!.call).toMatchObject({ messageCount: 1 });
      expect(await alice.rpc.calls.get({ callId: call.id })).toMatchObject({
        cardMessageId: card!.id,
        messageCount: 1,
      });
    });

    it('lists the calls you were in and the ones you missed', async () => {
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      const missed = await alice.rpc.calls.start({ channelId: direct.id });
      await webhook({ type: 'joined', callId: missed.id, userId: alice.id });
      await webhook({ type: 'finished', callId: missed.id });

      const channel = await alice.rpc.channels.create({ workspaceId, name: 'recent' });
      await carol.rpc.channels.join({ channelId: channel.id });
      const attended = await alice.rpc.calls.start({ channelId: channel.id });
      await webhook({ type: 'joined', callId: attended.id, userId: carol.id });
      const live = await alice.rpc.calls.start({
        channelId: (await alice.rpc.channels.create({ workspaceId, name: 'still-on' })).id,
      });
      await webhook({ type: 'finished', callId: attended.id });

      const ids = async (member: Member) =>
        (await member.rpc.calls.recent({ workspaceId })).map(({ id }) => id);
      expect(await ids(bob)).toContain(missed.id);
      expect(await ids(bob)).not.toContain(attended.id);
      expect(await ids(carol)).toContain(attended.id);
      expect(await ids(carol)).not.toContain(missed.id);
      expect(await ids(alice)).not.toContain(live.id);
    });

    it('rings the other side of a direct call on the devices that take calls', async () => {
      const device = (person: string, purpose: string) =>
        `https://push.example.com/ring-${person}-${purpose}`;
      const pushedTo = (endpoint: string) => t.pushed.filter((push) => push.endpoint === endpoint);
      for (const [person, client] of [
        ['alice', alice],
        ['bob', bob],
        ['carol', carol],
      ] as const)
        for (const purpose of ['alerts', 'calls'] as const)
          await client.rpc.notifications.subscribe({
            endpoint: device(person, purpose),
            keys: { p256dh: 'k', auth: 'a' },
            purpose,
          });

      const room = await alice.rpc.channels.create({ workspaceId, name: 'no-ring' });
      await carol.rpc.channels.join({ channelId: room.id });
      await alice.rpc.calls.start({ channelId: room.id });

      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      const call = await alice.rpc.calls.start({ channelId: direct.id });
      await vi.waitFor(() => expect(pushedTo(device('bob', 'calls'))).toHaveLength(1));
      expect(pushedTo(device('bob', 'calls'))[0]).toMatchObject({
        ttl: 30,
        payload: {
          title: alice.name,
          body: 'Incoming call',
          url: `/acme-calls/c/${direct.id}`,
          event: {
            type: 'call',
            workspaceId,
            callId: call.id,
            channelId: direct.id,
            caller: { id: alice.id, name: alice.name },
          },
        },
      });
      await vi.waitFor(() => expect(pushedTo(device('bob', 'alerts'))).toHaveLength(1));
      expect(pushedTo(device('bob', 'alerts'))[0]!.payload.event).toMatchObject({
        type: 'message',
        channelId: direct.id,
      });

      await bob.rpc.calls.start({ channelId: direct.id });
      expect(pushedTo(device('bob', 'calls'))).toHaveLength(1);
      expect(pushedTo(device('alice', 'calls'))).toEqual([]);
      expect(pushedTo(device('carol', 'calls'))).toEqual([]);
    });

    it('hides calls in private conversations from outsiders', async () => {
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      const call = await alice.rpc.calls.start({ channelId: direct.id });

      expect(await bob.rpc.calls.get({ callId: call.id })).toMatchObject({ id: call.id });
      await expect(carol.rpc.calls.get({ callId: call.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      await expect(carol.rpc.calls.join({ callId: call.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      expect(await carol.rpc.calls.active({ workspaceId })).not.toContainEqual(
        expect.objectContaining({ id: call.id }),
      );
    });

    it('tells only the people in a private channel about its call', async () => {
      const [head] = await t.db
        .select({ seq: eventSequences.lastSeq })
        .from(eventSequences)
        .where(eq(eventSequences.workspaceId, workspaceId));
      const secret = await alice.rpc.channels.create({
        workspaceId,
        name: 'secret-call',
        kind: 'private',
      });
      await alice.rpc.channels.addMember({ channelId: secret.id, userId: bob.id });
      const call = await alice.rpc.calls.start({ channelId: secret.id });
      await bob.rpc.calls.decline({ callId: call.id });
      const about = async (member: Member) =>
        (await member.rpc.events.list({ workspaceId, after: head?.seq ?? 0, limit: 500 }))
          .filter((event) => (event.data as { callId?: string }).callId === call.id)
          .map((event) => event.type);
      expect(await about(bob)).toEqual(expect.arrayContaining(['call.started', 'call.declined']));
      expect(await about(carol)).toEqual([]);
    });

    it('tells a bot in a direct conversation that a call started', async () => {
      const url = 'https://bots.example.com/call-watcher';
      const bot = await alice.rpc.bots.create({ workspaceId, name: 'Call watcher' });
      await alice.rpc.bots.update({ botId: bot.id, webhookUrl: url });
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bot.id] });
      await alice.rpc.calls.start({ channelId: direct.id });
      await t.announce.idle();
      const delivered = t.received
        .filter((request) => request.url === url)
        .map((request) => JSON.parse(request.body) as { type: string; data: unknown });
      expect(delivered).toContainEqual(
        expect.objectContaining({
          type: 'message.created',
          data: expect.objectContaining({
            reasons: ['direct'],
            message: expect.objectContaining({ body: 'Started a call' }),
          }),
        }),
      );
    });

    it('lets nobody back into a call once they left the workspace', async () => {
      const dave = await join();
      const channel = await alice.rpc.channels.create({ workspaceId, name: 'leavers' });
      await dave.rpc.channels.join({ channelId: channel.id });
      const call = await alice.rpc.calls.start({ channelId: channel.id });
      await dave.rpc.calls.join({ callId: call.id });
      await webhook({ type: 'joined', callId: call.id, userId: dave.id });
      await webhook({ type: 'left', callId: call.id, userId: dave.id });

      await alice.rpc.members.remove({ workspaceId, userId: dave.id });
      await expect(dave.rpc.calls.join({ callId: call.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      await expect(dave.rpc.calls.messages({ callId: call.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });

    it('refuses unsigned media webhooks', async () => {
      const response = await webhook({ type: 'finished', callId: crypto.randomUUID() }, 'forged');
      expect(response.status).toBe(401);
    });
  });

  describe('links and guests', () => {
    it('lets a guest in once a member admits them', async () => {
      const link = await alice.rpc.callLinks.create({ workspaceId, title: 'Customer demo' });
      expect(link.code).toMatch(/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/);

      const anonymous = t.client({ origin: origin });
      expect(await anonymous.callLinks.lookup({ code: link.code })).toMatchObject({
        title: 'Customer demo',
        workspace: { slug: 'acme-calls' },
        access: 'anonymous',
        activeCallId: null,
      });

      const guest = await signInAsGuest('Dana from Globex');
      expect(await guest.callLinks.lookup({ code: link.code })).toMatchObject({
        access: 'outsider',
      });
      const request = await guest.callLinks.knock({ code: link.code });
      expect(request).toMatchObject({ status: 'pending', callId: null });
      expect((await guest.callLinks.knock({ code: link.code })).id).toBe(request.id);

      const call = await bob.rpc.callLinks.enter({ code: link.code });
      expect(call).toMatchObject({ linkId: link.id, title: 'Customer demo', channelId: null });
      expect(await alice.rpc.callLinks.list({ workspaceId })).toContainEqual(
        expect.objectContaining({ id: link.id, activeCallId: call.id }),
      );
      expect(await alice.rpc.callLinks.lookup({ code: link.code })).toMatchObject({
        access: 'member',
        activeCallId: call.id,
      });
      expect(await alice.rpc.callLinks.enter({ code: link.code })).toMatchObject({ id: call.id });
      expect(await bob.rpc.calls.requests({ callId: call.id })).toMatchObject([
        { id: request.id, name: 'Dana from Globex' },
      ]);
      await expect(guest.calls.join({ callId: call.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });

      await bob.rpc.calls.decide({ requestId: request.id, admit: true });
      expect(await guest.callLinks.request({ requestId: request.id })).toMatchObject({
        status: 'admitted',
        callId: call.id,
      });
      const { token } = await guest.calls.join({ callId: call.id });
      const guestId = token.split(':')[1]!;
      await webhook({ type: 'joined', callId: call.id, userId: guestId });
      await guest.calls.send({ callId: call.id, body: 'Hi all' });

      expect(await bob.rpc.calls.get({ callId: call.id })).toMatchObject({
        participants: [{ userId: guestId, name: 'Dana from Globex', guest: true, present: true }],
      });
      expect(await bob.rpc.calls.messages({ callId: call.id })).toMatchObject([
        { authorId: guestId, body: 'Hi all' },
      ]);
    });

    it('lets the creator and admins change a link', async () => {
      const admin = await t.join(alice, workspaceId, { role: 'admin' });
      const link = await bob.rpc.callLinks.create({ workspaceId, title: 'Bob sync' });
      await expect(
        carol.rpc.callLinks.update({ linkId: link.id, title: 'Carol sync' }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(
        await bob.rpc.callLinks.update({ linkId: link.id, title: 'Bob’s sync' }),
      ).toMatchObject({ title: 'Bob’s sync' });
      expect(
        await admin.rpc.callLinks.update({ linkId: link.id, title: 'Team sync' }),
      ).toMatchObject({ title: 'Team sync' });
    });

    it('keeps guests away from everything but their call', async () => {
      const guest = await signInAsGuest('Eve');
      await expect(guest.users.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
      await expect(
        guest.workspaces.create({ name: 'Mine', slug: 'guest-workspace' }),
      ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
      await expect(guest.calls.active({ workspaceId })).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      });

      const link = await alice.rpc.callLinks.create({ workspaceId, title: 'Private' });
      await guest.callLinks.knock({ code: link.code });
      const call = await alice.rpc.callLinks.enter({ code: link.code });
      const [request] = await alice.rpc.calls.requests({ callId: call.id });
      await alice.rpc.calls.decide({ requestId: request!.id, admit: false });
      await expect(guest.calls.messages({ callId: call.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });

    it('turns guests away from members-only links and retired links', async () => {
      const link = await alice.rpc.callLinks.create({
        workspaceId,
        title: 'Board',
        guestsAllowed: false,
      });
      await expect(alice.rpc.callLinks.knock({ code: link.code })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
      const guest = await signInAsGuest('Mallory');
      await expect(guest.callLinks.knock({ code: link.code })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });

      await expect(bob.rpc.callLinks.delete({ linkId: link.id })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await alice.rpc.callLinks.delete({ linkId: link.id });
      await expect(bob.rpc.callLinks.enter({ code: link.code })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });
  });

  describe('reconciling with the media server', () => {
    it('ends calls whose room is gone and catches up on who is there', async () => {
      const gone = await alice.rpc.channels.create({ workspaceId, name: 'gone' });
      const kept = await alice.rpc.channels.create({ workspaceId, name: 'kept' });
      const lost = await alice.rpc.calls.start({ channelId: gone.id });
      const live = await alice.rpc.calls.start({ channelId: kept.id });
      t.media.rooms.delete(lost.id);
      t.media.rooms.get(live.id)!.add(alice.id);

      await t.callKeeper.reconcile(new Date(Date.now() + 2 * 60 * 1000));

      expect(await alice.rpc.calls.get({ callId: lost.id })).toMatchObject({
        endedAt: expect.any(Date),
      });
      expect(await alice.rpc.calls.get({ callId: live.id })).toMatchObject({
        endedAt: null,
        participants: [{ userId: alice.id, present: true }],
      });
    });
  });
});
