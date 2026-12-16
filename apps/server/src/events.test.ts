import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { sessions } from '@opencompany/db/schema';
import { createHarness, nextEvent, origin, type Harness } from './testing/harness.ts';

describe('events', () => {
  let t: Harness;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let ownerId: string;
  let workspaceId: string;

  const head = async () =>
    (await owner.rpc.events.list({ workspaceId, limit: 500 })).at(-1)?.seq ?? 0;

  async function signInAgain() {
    const response = await t.fetch('/auth/sign-in', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ email: 'owner@example.com', password: 'correct-horse-battery' }),
    });
    return response.headers.get('set-cookie')!.split(';')[0]!;
  }

  async function follow(client: ReturnType<Harness['client']>) {
    const stream = await client.events.subscribe({ workspaceId, after: (await head()) - 1 });
    await nextEvent(stream);
    return stream;
  }

  beforeAll(async () => {
    t = await createHarness();
    owner = await t.signUp('owner@example.com');
    ownerId = (await owner.rpc.users.me()).id;
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
  });

  it('records changes as a gapless ordered log', async () => {
    const bot = await owner.rpc.bots.create({ workspaceId, name: 'Scout' });
    await owner.rpc.bots.delete({ botId: bot.id });

    const events = await owner.rpc.events.list({ workspaceId });
    expect(events.map(({ seq, type }) => [seq, type])).toEqual([
      [1, 'workspace.created'],
      [2, 'team.created'],
      [3, 'bot.created'],
      [4, 'bot.deleted'],
    ]);
    expect(events[2]).toMatchObject({ actorId: ownerId, data: { botId: bot.id, name: 'Scout' } });
    expect(await owner.rpc.events.list({ workspaceId, after: 3 })).toEqual([events[3]]);
  });

  it('records what an update changed', async () => {
    const [team] = await owner.rpc.teams.list({ workspaceId });
    const issue = await owner.rpc.issues.create({ teamId: team!.id, title: 'Draft' });
    const since = await head();
    await owner.rpc.issues.update({ issueId: issue.id, title: 'Final', priority: 2 });

    const [updated] = await owner.rpc.events.list({ workspaceId, after: since });
    expect(updated).toMatchObject({
      type: 'issue.updated',
      data: {
        changes: [
          { field: 'title', from: 'Draft', to: 'Final' },
          { field: 'priority', from: 0, to: 2 },
        ],
      },
    });
  });

  it('streams new events as they commit', async () => {
    const controller = new AbortController();
    const stream = await owner.rpc.events.subscribe(
      { workspaceId, after: await head() },
      { signal: controller.signal },
    );

    const bot = await owner.rpc.bots.create({ workspaceId, name: 'Live' });
    expect((await nextEvent(stream)).value).toMatchObject({
      type: 'bot.created',
      data: { botId: bot.id },
    });
    controller.abort();
  });

  it('catches up from a cursor before going live', async () => {
    const controller = new AbortController();
    const stream = await owner.rpc.events.subscribe(
      { workspaceId, after: 2 },
      { signal: controller.signal },
    );
    expect((await nextEvent(stream)).value).toMatchObject({ seq: 3, type: 'bot.created' });
    expect((await nextEvent(stream)).value).toMatchObject({ seq: 4, type: 'bot.deleted' });
    controller.abort();
  });

  it('reaches subscribers on other server instances', async () => {
    const other = await t.startInstance();
    const controller = new AbortController();
    const stream = await other
      .client({ cookie: owner.cookie, origin })
      .events.subscribe({ workspaceId, after: await head() }, { signal: controller.signal });

    const bot = await owner.rpc.bots.create({ workspaceId, name: 'Remote' });
    expect((await nextEvent(stream)).value).toMatchObject({
      type: 'bot.created',
      data: { botId: bot.id },
    });
    controller.abort();
    await other.lifecycle.shutdown();
  });

  it('hides the log from outsiders', async () => {
    const outsider = await t.signUp('outsider@example.com');
    await expect(outsider.rpc.events.list({ workspaceId })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      outsider.rpc.events.subscribe({ workspaceId }).then((stream) => nextEvent(stream)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('ends a stream once its subscriber leaves the workspace', async () => {
    const bot = await owner.rpc.bots.create({ workspaceId, name: 'Leaving' });
    const { token } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
    await owner.rpc.bots.manifest.submit({
      botId: bot.id,
      manifest: { version: 1, scopes: ['events:read'] },
    });
    const stream = await t
      .client({ authorization: `Bearer ${token}` })
      .events.subscribe({ workspaceId, after: await head() });

    await owner.rpc.bots.delete({ botId: bot.id });
    await expect(nextEvent(stream)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('ends streams on every instance once their session signs out', async () => {
    const cookie = await signInAgain();
    const other = await t.startInstance();
    const stream = await follow(other.client({ cookie, origin }));

    await t.fetch('/auth/sign-out', { method: 'POST', headers: { cookie, origin } });
    await expect(nextEvent(stream)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await other.lifecycle.shutdown();
  });

  it('checks again after missing sign-outs while reconnecting to the database', async () => {
    const client = t.client({ cookie: await signInAgain(), origin });
    const stream = await follow(client);
    const current = (await client.account.sessions()).find(({ current }) => current)!;

    await t.db.delete(sessions).where(eq(sessions.id, current.id));
    t.reconnectListeners();
    await expect(nextEvent(stream)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('ends the streams of sessions signed out from another device', async () => {
    const client = t.client({ cookie: await signInAgain(), origin });
    const events = await follow(client);
    const notifications = await client.notifications.stream();
    await notifications.next();

    await owner.rpc.account.signOutOtherSessions();
    await expect(nextEvent(events)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(notifications.next()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('ends the streams of someone removed from the workspace', async () => {
    const member = await t.join({ rpc: owner.rpc }, workspaceId);
    const stream = await follow(member.rpc);

    await owner.rpc.members.remove({ workspaceId, userId: member.id });
    await expect(nextEvent(stream)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('closes open streams on shutdown', async () => {
    const instance = await t.startInstance();
    const stream = await instance
      .client({ cookie: owner.cookie, origin })
      .events.subscribe({ workspaceId });
    const next = nextEvent(stream);
    await instance.lifecycle.shutdown();
    expect(await next).toEqual({ done: true, value: undefined });
  });
});
