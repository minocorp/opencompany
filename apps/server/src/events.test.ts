import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness, nextEvent, origin } from './testing/harness.ts';

describe('events', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof t.signUp>>;
  let ownerId: string;
  let workspaceId: string;

  const head = async () =>
    (await owner.rpc.events.list({ workspaceId, limit: 500 })).at(-1)?.seq ?? 0;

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
    const stream = await t
      .client({ authorization: `Bearer ${token}` })
      .events.subscribe({ workspaceId, after: await head() });

    await owner.rpc.bots.delete({ botId: bot.id });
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
