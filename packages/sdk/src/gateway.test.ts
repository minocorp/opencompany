import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { botConnections, botDeliveries, runs } from '@opencompany/db/schema';
import { serve, type Event, type EventContext, type Tools } from './bot.ts';
import { createClient, streamMessage, type Ui } from './index.ts';
import { createHarness } from '@opencompany/server/testing';

type Received = { event: Event; context: EventContext };

async function until<Value>(
  check: () => Promise<Value | undefined> | Value | undefined,
  timeout = 5000,
) {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await check();
    if (value !== undefined && value !== false) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe('bot gateway', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let url: string;
  let owner: Awaited<ReturnType<typeof join>>;
  let alice: Awaited<ReturnType<typeof join>>;
  let workspaceId: string;
  let accounts = 0;
  const stops: AbortController[] = [];

  async function join() {
    const person = await t.signUp(`member${++accounts}@example.com`);
    if (workspaceId) {
      const { token } = await owner.rpc.invitations.create({ workspaceId });
      await person.rpc.invitations.accept({ token });
    }
    return { ...person, id: (await person.rpc.users.me()).id };
  }

  async function startBot(
    name: string,
    setup: {
      tools?: Tools;
      manifest?: Record<string, unknown>;
      types?: string[];
      handle?: (event: Event, context: EventContext) => Promise<void> | void;
    } = {},
  ) {
    const bot = await owner.rpc.bots.create({ workspaceId, name });
    const { token } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
    const connection = { url, token };
    const client = createClient(connection);
    if (setup.manifest) {
      const submitted = await client.bots.manifest.submit({
        botId: bot.id,
        manifest: { version: 1, ...setup.manifest } as never,
      });
      if (submitted.status === 'pending')
        await owner.rpc.bots.manifest.review({
          botId: bot.id,
          manifestId: submitted.id,
          decision: 'approve',
        });
    }
    const received: Received[] = [];
    const stop = new AbortController();
    stops.push(stop);
    let ready = false;
    const serving = serve(connection, {
      signal: stop.signal,
      concurrency: 4,
      tools: setup.tools ?? {},
      ...(setup.types && { types: setup.types }),
      onStatus: (status) => {
        if (status === 'ready') ready = true;
      },
      onError: () => {},
      async handle(event, context) {
        received.push({ event, context });
        await setup.handle?.(event, context);
      },
    });
    await until(() => ready);
    await until(async () => (await owner.rpc.bots.get({ botId: bot.id })).online);
    return { id: bot.id, token, client, received, stop, serving };
  }

  async function connectAgain(
    token: string,
    { types, at = url }: { types?: string[]; at?: string } = {},
  ) {
    const received: Received[] = [];
    const stop = new AbortController();
    stops.push(stop);
    let ready = false;
    serve(
      { url: at, token },
      {
        signal: stop.signal,
        ...(types && { types }),
        onStatus: (status) => {
          if (status === 'ready') ready = true;
        },
        onError: () => {},
        handle(event, context) {
          received.push({ event, context });
        },
      },
    ).catch(() => {});
    await until(() => ready);
    return { received, stop };
  }

  async function connectionsUp(botId: string, count: number) {
    await until(async () => {
      const up = await t.db
        .select({ id: botConnections.id })
        .from(botConnections)
        .where(eq(botConnections.botId, botId));
      return up.length === count || undefined;
    });
  }

  async function mentionedDeliveries(botId: string) {
    return t.db
      .select()
      .from(botDeliveries)
      .where(and(eq(botDeliveries.botId, botId), eq(botDeliveries.type, 'message.created')));
  }

  async function unapprovedBot(name: string) {
    const bot = await owner.rpc.bots.create({ workspaceId, name });
    const { token } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
    const client = createClient({ url, token });
    const subscribe = async (subscriptions: { type: string; scope: string }[]) => {
      const submitted = await client.bots.manifest.submit({
        botId: bot.id,
        manifest: { version: 1, subscriptions } as never,
      });
      if (submitted.status === 'pending')
        await owner.rpc.bots.manifest.review({
          botId: bot.id,
          manifestId: submitted.id,
          decision: 'approve',
        });
    };
    return { id: bot.id, token, subscribe };
  }

  async function room(name: string, ...memberIds: string[]) {
    const channel = await owner.rpc.channels.create({ workspaceId, name });
    for (const userId of memberIds)
      await owner.rpc.channels.addMember({ channelId: channel.id, userId });
    return channel;
  }

  beforeAll(async () => {
    t = await createHarness();
    url = await t.listen();
    owner = await join();
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    alice = await join();
  });

  afterAll(async () => {
    for (const stop of stops) stop.abort();
    await t.lifecycle.shutdown();
  });

  it('delivers mentions, completes the run when the handler returns and lets the bot reply', async () => {
    const helper = await startBot('Helper', {
      async handle(event, context) {
        if (event.type !== 'message.created') return;
        await helper.client.messages.send(
          {
            channelId: event.data.channel.id,
            threadId: event.data.message.threadId ?? event.data.message.id,
            runId: context.run!.id,
            body: 'On it',
          },
          { context: { idempotencyKey: context.idempotencyKey('reply') } },
        );
      },
    });
    const channel = await room('general', alice.id, helper.id);
    const question = await alice.rpc.messages.send({
      channelId: channel.id,
      body: `<@${helper.id}> can you check the build?`,
    });

    const replies = await until(async () => {
      const found = await alice.rpc.messages.replies({ messageId: question.id });
      return found.length > 0 ? found : undefined;
    });
    expect(replies).toMatchObject([{ authorId: helper.id, body: 'On it' }]);
    const delivered = helper.received.find(({ event }) => event.type === 'message.created')!;
    expect(delivered.event).toMatchObject({
      actor: { id: alice.id, kind: 'human' },
      data: { reasons: ['mention'], message: { id: question.id } },
    });
    await until(async () => {
      const [run] = await t.db.select().from(runs).where(eq(runs.id, delivered.context.run!.id));
      return run?.status === 'completed' || undefined;
    });
    const [run] = await alice.rpc.runs.list({ channelId: channel.id });
    expect(run).toMatchObject({ botId: helper.id, requestedBy: alice.id, threadId: question.id });
    await until(async () => {
      const left = await t.db
        .select()
        .from(botDeliveries)
        .where(and(eq(botDeliveries.botId, helper.id), eq(botDeliveries.type, 'message.created')));
      return left.length === 0 || undefined;
    });
  });

  it('runs a slash tool with the caller as the user and answers privately', async () => {
    const deployer = await startBot('Deployer', {
      manifest: {
        scopes: ['issues:read'],
        tools: [
          {
            name: 'whoami',
            description: 'Says who called',
            inputSchema: {
              type: 'object',
              properties: { loud: { type: 'boolean' } },
            },
          },
        ],
      },
      tools: {
        async whoami(call) {
          const text = `You are ${call.user!.name}`;
          return call.arguments.loud ? text.toUpperCase() : text;
        },
      },
    });
    const channel = await room('deploys', alice.id, deployer.id);
    const outcome = await alice.rpc.tools.invoke({
      botId: deployer.id,
      tool: 'whoami',
      surface: 'slash',
      arguments: { loud: true },
      context: { channelId: channel.id },
    });
    expect(outcome).toMatchObject({
      status: 'completed',
      result: { content: [{ type: 'text', text: 'YOU ARE MEMBER2' }] },
    });
    const ephemerals = await until(async () => {
      const found = await alice.rpc.ephemerals.list({ channelId: channel.id });
      return found.length > 0 ? found : undefined;
    });
    expect(ephemerals).toMatchObject([{ body: 'YOU ARE MEMBER2', authorId: deployer.id }]);
    expect(await owner.rpc.ephemerals.list({ channelId: channel.id })).toEqual([]);

    const tools = await alice.rpc.tools.list({
      workspaceId,
      surface: 'slash',
      channelId: channel.id,
    });
    expect(tools).toMatchObject([{ botId: deployer.id, name: 'whoami' }]);
  });

  it('finishes deferred tool calls later', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow = await startBot('Slow', {
      manifest: { tools: [{ name: 'report' }] },
      tools: {
        async report(call) {
          await call.defer();
          await gate;
          return { content: [{ type: 'text', text: 'Report is ready' }] };
        },
      },
    });
    const channel = await room('reports', alice.id, slow.id);
    const outcome = await alice.rpc.tools.invoke({
      botId: slow.id,
      tool: 'report',
      surface: 'slash',
      context: { channelId: channel.id },
    });
    expect(outcome.status).toBe('deferred');
    release();
    const ephemerals = await until(async () => {
      const found = await alice.rpc.ephemerals.list({ channelId: channel.id });
      return found.length > 0 ? found : undefined;
    });
    expect(ephemerals).toMatchObject([{ body: 'Report is ready' }]);
  });

  it('lets a button call a tool once and updates the message', async () => {
    const pressedBy: string[] = [];
    const approver = await startBot('Approver', {
      manifest: {
        tools: [
          {
            name: 'approve',
            surfaces: ['ui'],
            inputSchema: {
              type: 'object',
              properties: { number: { type: 'integer' } },
              required: ['number'],
            },
          },
        ],
      },
      tools: {
        async approve(call) {
          pressedBy.push(call.user!.id);
          return {
            content: [{ type: 'text', text: 'Approved' }],
            _meta: { opencompany: { update: { body: `#${call.arguments.number} approved` } } },
          };
        },
      },
    });
    const channel = await room('approvals', alice.id, approver.id);
    const ui: Ui = {
      catalog: 'opencompany/1',
      spec: {
        root: 'card',
        elements: {
          card: { type: 'Card', props: { title: 'Merge #42?' }, children: ['actions'] },
          actions: { type: 'Actions', props: {}, children: ['merge'] },
          merge: {
            type: 'Button',
            props: { label: 'Merge', style: 'primary', once: true },
            on: { press: { action: 'approve', params: { number: 42 } } },
          },
        },
      },
    };
    await expect(
      approver.client.messages.send({
        channelId: channel.id,
        body: 'Merge #42?',
        ui: {
          ...ui,
          spec: {
            ...ui.spec,
            elements: {
              ...ui.spec.elements,
              merge: { ...ui.spec.elements.merge!, on: { press: { action: 'nope' } } },
            },
          },
        },
      }),
    ).rejects.toThrow('not one of your tools');
    const message = await approver.client.messages.send({
      channelId: channel.id,
      body: 'Merge #42?',
      ui,
    });
    expect(message.ui?.spec.root).toBe('card');

    const press = () =>
      alice.rpc.tools.invoke({
        botId: approver.id,
        tool: 'approve',
        surface: 'ui',
        arguments: { number: 42 },
        context: { messageId: message.id, elementId: 'merge' },
      });
    expect((await press()).status).toBe('completed');
    await expect(press()).rejects.toThrow('Someone already handled this');
    await expect(
      alice.rpc.tools.invoke({
        botId: approver.id,
        tool: 'approve',
        surface: 'slash',
        arguments: { number: 1 },
        context: { channelId: channel.id },
      }),
    ).rejects.toThrow('No such tool');
    expect(pressedBy).toEqual([alice.id]);
    await until(
      async () =>
        (await alice.rpc.messages.get({ messageId: message.id })).body === '#42 approved' ||
        undefined,
    );
  });

  it('lets a button on a private reply post into the channel, not a thread', async () => {
    const posted: { channelId?: string | undefined; threadId?: string | null | undefined }[] = [];
    const card: Ui = {
      catalog: 'opencompany/1',
      spec: {
        root: 'share',
        elements: {
          share: {
            type: 'Button',
            props: { label: 'Post to channel' },
            on: { press: { action: 'share' } },
          },
        },
      },
    };
    const sharer = await startBot('Sharer', {
      manifest: {
        scopes: ['messages:write'],
        tools: [{ name: 'peek' }, { name: 'share', surfaces: ['ui'] }],
      },
      tools: {
        peek: () => ({ _meta: { opencompany: { ephemeral: { body: 'Only you', ui: card } } } }),
        async share(call) {
          posted.push(call.context);
          await sharer.client.messages.send({
            channelId: call.context.channelId!,
            ...(call.context.threadId && { threadId: call.context.threadId }),
            body: 'For everyone',
          });
          return 'Posted';
        },
      },
    });
    const channel = await room('sharing', alice.id, sharer.id);
    await alice.rpc.tools.invoke({
      botId: sharer.id,
      tool: 'peek',
      surface: 'slash',
      context: { channelId: channel.id },
    });
    const [ephemeral] = await until(async () => {
      const found = await alice.rpc.ephemerals.list({ channelId: channel.id });
      return found.length > 0 ? found : undefined;
    });
    const outcome = await alice.rpc.tools.invoke({
      botId: sharer.id,
      tool: 'share',
      surface: 'ui',
      context: { messageId: ephemeral!.id, elementId: 'share' },
    });
    expect(outcome.status).toBe('completed');
    expect(posted).toMatchObject([{ channelId: channel.id, threadId: null }]);
    const listed = await alice.rpc.messages.list({ channelId: channel.id });
    expect(listed.map(({ body }) => body)).toContain('For everyone');
  });

  it('opens a form for the caller and takes its submission', async () => {
    const submitted: unknown[] = [];
    const form: Ui = {
      catalog: 'opencompany/1',
      spec: {
        root: 'form',
        elements: {
          form: { type: 'Form', props: {}, children: ['title', 'send'] },
          title: { type: 'TextInput', props: { label: 'Title', value: { $bindState: '/title' } } },
          send: {
            type: 'Button',
            props: { label: 'File', style: 'primary' },
            on: { press: { action: 'file', params: { title: { $state: '/title' } } } },
          },
        },
        state: { title: '' },
      },
    };
    const filer = await startBot('Filer', {
      manifest: {
        tools: [
          { name: 'report', surfaces: ['slash'] },
          {
            name: 'file',
            surfaces: ['ui'],
            inputSchema: {
              type: 'object',
              properties: { title: { type: 'string' } },
              required: ['title'],
            },
          },
        ],
      },
      tools: {
        report: async () => ({
          content: [],
          _meta: { opencompany: { form: { title: 'Report a bug', ui: form } } },
        }),
        async file(call) {
          if (call.arguments.title === '')
            return {
              content: [],
              _meta: { opencompany: { errors: { title: 'Give it a title' } } },
            };
          submitted.push(call.arguments);
          return 'Filed';
        },
      },
    });
    const channel = await room('bugs', alice.id, filer.id);
    const opened = await alice.rpc.tools.invoke({
      botId: filer.id,
      tool: 'report',
      surface: 'slash',
      arguments: {},
      context: { channelId: channel.id },
    });
    expect(opened.result?._meta).toMatchObject({
      opencompany: { form: { title: 'Report a bug' } },
    });

    const submit = (title: string, by = alice) =>
      by.rpc.tools.invoke({
        botId: filer.id,
        tool: 'file',
        surface: 'ui',
        arguments: { title },
        context: { formId: opened.callId, elementId: 'send' },
      });
    expect((await submit('')).result?._meta).toMatchObject({
      opencompany: { errors: { title: 'Give it a title' } },
    });
    await expect(submit('Crash', owner)).rejects.toThrow();
    expect((await submit('Crash')).status).toBe('completed');
    expect(submitted).toEqual([{ title: 'Crash' }]);
  });

  it('streams a message and notifies only when it is finished', async () => {
    const writer = await startBot('Writer');
    const channel = await room('writing', alice.id, writer.id);
    const stream = await streamMessage(writer.client, { channelId: channel.id }, { interval: 5 });
    expect(stream.message).toMatchObject({ streaming: true, body: '' });
    stream.write('Hello');
    stream.write(', world');
    await stream.flush();
    expect(await alice.rpc.messages.get({ messageId: stream.message.id })).toMatchObject({
      body: 'Hello, world',
      streaming: true,
    });
    await expect(
      writer.client.messages.append({ messageId: stream.message.id, offset: 3, text: 'xx' }),
    ).rejects.toMatchObject({ code: 'CONFLICT', data: { length: 12 } });
    expect(
      await writer.client.messages.append({
        messageId: stream.message.id,
        offset: 5,
        text: ', world',
      }),
    ).toEqual({ length: 12 });
    const finished = await stream.finish({ body: `Hello, world <@${alice.id}>` });
    expect(finished).toMatchObject({ streaming: false, mentions: [alice.id] });
  });

  it('tells the bot when someone stops its run', async () => {
    let aborted = false;
    const worker = await startBot('Worker', {
      async handle(event, context) {
        if (event.type !== 'message.created') return;
        await new Promise<void>((resolve) => {
          context.signal.addEventListener('abort', () => {
            aborted = true;
            resolve();
          });
        });
        await worker.client.runs.update({ runId: context.run!.id, status: 'cancelled' });
      },
    });
    const channel = await room('long', alice.id, worker.id);
    await alice.rpc.messages.send({
      channelId: channel.id,
      body: `<@${worker.id}> take your time`,
    });
    const run = await until(async () => (await alice.rpc.runs.list({ channelId: channel.id }))[0]);
    await expect(owner.rpc.runs.cancel({ runId: run.id })).resolves.toMatchObject({
      cancelRequestedAt: expect.any(Date),
    });
    await until(() => aborted || undefined);
    await until(
      async () => (await alice.rpc.runs.get({ runId: run.id })).status === 'cancelled' || undefined,
    );
  });

  it('follows subscribed events from its cursor', async () => {
    const watcher = await startBot('Watcher', {
      manifest: { subscriptions: [{ type: 'channel.created', scope: 'workspace' }] },
    });
    await owner.rpc.channels.create({ workspaceId, name: 'watched' });
    const seen = await until(() =>
      watcher.received.find(({ event }) => event.type === 'unknown' || event.seq !== null),
    );
    expect(seen.event).toMatchObject({ seq: expect.any(Number) });
  });

  it('hands subscribed events to another connection when the first one goes', async () => {
    const first = await startBot('Relay', {
      manifest: { subscriptions: [{ type: 'channel.created', scope: 'workspace' }] },
    });
    const second = await connectAgain(first.token);
    first.stop.abort();
    await until(() => {
      const open = t.bots.connectionsOf(first.id);
      return (open.length === 1 && open[0]!.observing) || undefined;
    });
    await owner.rpc.channels.create({ workspaceId, name: 'relayed' });
    await until(() => second.received.find(({ event }) => event.seq !== null));
  });

  it('gives events a connection does not take to one that does', async () => {
    const picky = await startBot('Picky', { types: ['issue.assigned'] });
    const other = await connectAgain(picky.token);
    await connectionsUp(picky.id, 2);
    const channel = await room('picky', alice.id, picky.id);
    const question = await alice.rpc.messages.send({
      channelId: channel.id,
      body: `<@${picky.id}> are you there?`,
    });
    const delivered = await until(() =>
      other.received.find(({ event }) => event.type === 'message.created'),
    );
    expect(delivered.event).toMatchObject({ data: { message: { id: question.id } } });
    expect(picky.received).toEqual([]);
  });

  it('drops events no connection takes, and keeps them while none is up', async () => {
    const picky = await startBot('Choosy', { types: ['issue.assigned'] });
    await connectionsUp(picky.id, 1);
    const channel = await room('choosy', alice.id, picky.id);
    await alice.rpc.messages.send({ channelId: channel.id, body: `<@${picky.id}> hello?` });
    await until(async () => (await mentionedDeliveries(picky.id)).length === 1 || undefined);
    await t.bots.sweep();
    expect(await mentionedDeliveries(picky.id)).toEqual([]);
    expect(picky.received).toEqual([]);

    picky.stop.abort();
    await connectionsUp(picky.id, 0);
    await alice.rpc.messages.send({ channelId: channel.id, body: `<@${picky.id}> later then` });
    await until(async () => (await mentionedDeliveries(picky.id)).length === 1 || undefined);
    await t.bots.sweep();
    expect(await mentionedDeliveries(picky.id)).toMatchObject([{ status: 'pending' }]);
  });

  it('hands an observed event it does not take to a connection that does', async () => {
    const picky = await startBot('Sharer', {
      types: ['issue.assigned'],
      manifest: { subscriptions: [{ type: 'channel.created', scope: 'workspace' }] },
    });
    await until(() => t.bots.connectionsOf(picky.id)[0]?.observing);
    const other = await connectAgain(picky.token);
    await connectionsUp(picky.id, 2);
    await owner.rpc.channels.create({ workspaceId, name: 'handed-over' });
    const observed = await until(() => other.received.find(({ event }) => event.seq !== null));
    expect(observed.event).toMatchObject({ seq: expect.any(Number) });
    expect(picky.received).toEqual([]);
  });

  it('passes an observed event over connections that skip it to one on another server', async () => {
    const elsewhere = await t.startInstance();
    const elsewhereUrl = await elsewhere.listen();
    const first = await startBot('Router', {
      types: ['issue.assigned'],
      manifest: { subscriptions: [{ type: 'channel.created', scope: 'workspace' }] },
    });
    await until(() => t.bots.connectionsOf(first.id)[0]?.observing);
    const second = await connectAgain(first.token, { types: ['issue.assigned'] });
    const taker = await connectAgain(first.token, { at: elsewhereUrl });
    try {
      await connectionsUp(first.id, 3);
      await owner.rpc.channels.create({ workspaceId, name: 'far-away' });
      const observed = await until(() => taker.received.find(({ event }) => event.seq !== null));
      expect(observed.event).toMatchObject({ seq: expect.any(Number) });
      expect([...first.received, ...second.received]).toEqual([]);
    } finally {
      taker.stop.abort();
      await elsewhere.lifecycle.shutdown();
    }
  });

  it('observes on connections that started before their subscriptions were approved', async () => {
    const late = await unapprovedBot('Late');
    const channels = await connectAgain(late.token, { types: ['channel.created'] });
    await connectionsUp(late.id, 1);
    await late.subscribe([
      { type: 'channel.created', scope: 'workspace' },
      { type: 'document.created', scope: 'workspace' },
    ]);
    const documents = await connectAgain(late.token, { types: ['document.created'] });
    await connectionsUp(late.id, 2);
    await owner.rpc.channels.create({ workspaceId, name: 'approved-late' });
    await owner.rpc.documents.create({ workspaceId, title: 'Approved late', markdown: 'Hi' });
    await until(() => channels.received.find(({ event }) => event.seq !== null));
    await until(() => documents.received.find(({ event }) => event.seq !== null));
    expect(channels.received).toHaveLength(1);
    expect(documents.received).toHaveLength(1);
  });

  it('starts observing on a live connection once its subscriptions are approved', async () => {
    const waiting = await unapprovedBot('Waiting');
    const connection = await connectAgain(waiting.token);
    await connectionsUp(waiting.id, 1);
    await waiting.subscribe([{ type: 'channel.created', scope: 'workspace' }]);
    await owner.rpc.channels.create({ workspaceId, name: 'now-watched' });
    await until(() => connection.received.find(({ event }) => event.seq !== null));
  });

  it('keeps observing after a round fails', async () => {
    const steady = await startBot('Steady', {
      manifest: { subscriptions: [{ type: 'channel.created', scope: 'workspace' }] },
    });
    await until(() => t.bots.connectionsOf(steady.id)[0]?.observing);
    await t.db.execute(
      sql`alter table bot_cursors add constraint refuse_cursor check (seq < 0) not valid`,
    );
    try {
      await owner.rpc.channels.create({ workspaceId, name: 'while-broken' });
      await until(() => !t.bots.connectionsOf(steady.id)[0]?.observing || undefined);
    } finally {
      await t.db.execute(sql`alter table bot_cursors drop constraint refuse_cursor`);
    }
    await t.bots.subscriptionsChanged(steady.id);
    await owner.rpc.channels.create({ workspaceId, name: 'after-repair' });
    await until(
      () => new Set(steady.received.map(({ event }) => event.seq)).size >= 2 || undefined,
    );
  });

  it('observes on a connection whose registration failed', async () => {
    const holder = await startBot('Registrar', {
      types: ['issue.assigned'],
      manifest: { subscriptions: [{ type: 'channel.created', scope: 'workspace' }] },
    });
    await until(() => t.bots.connectionsOf(holder.id)[0]?.observing);
    await t.db.execute(
      sql`alter table bot_connections add constraint refuse_connections check (bot_id is null) not valid`,
    );
    let taker: Awaited<ReturnType<typeof connectAgain>>;
    try {
      taker = await connectAgain(holder.token);
      await until(
        () =>
          t.bots.connectionsOf(holder.id).filter(({ started }) => started).length === 2 ||
          undefined,
      );
    } finally {
      await t.db.execute(sql`alter table bot_connections drop constraint refuse_connections`);
    }
    await owner.rpc.channels.create({ workspaceId, name: 'unregistered' });
    await until(() => taker.received.find(({ event }) => event.seq !== null));
  });

  it('hands an observed event to another taker when the chosen one leaves first', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const holder = await startBot('Holder', {
      types: ['document.created'],
      manifest: {
        subscriptions: [
          { type: 'channel.created', scope: 'workspace' },
          { type: 'document.created', scope: 'workspace' },
        ],
      },
      handle: async (event) => {
        if (event.seq !== null) await held;
      },
    });
    await until(() => t.bots.connectionsOf(holder.id)[0]?.observing);
    const leaving = await connectAgain(holder.token, { types: ['channel.created'] });
    const staying = await connectAgain(holder.token, { types: ['channel.created'] });
    await connectionsUp(holder.id, 3);
    await owner.rpc.documents.create({ workspaceId, title: 'Hold on', markdown: 'Wait' });
    await until(() => holder.received.find(({ event }) => event.seq !== null));
    await owner.rpc.channels.create({ workspaceId, name: 'handed-late' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    leaving.stop.abort();
    await until(() => t.bots.connectionsOf(holder.id).length === 2 || undefined);
    release();
    await until(() => staying.received.find(({ event }) => event.seq !== null));
    expect(leaving.received).toEqual([]);
  });

  it('does not replay what happened while a bot had no subscriptions', async () => {
    const returning = await unapprovedBot('Returning');
    await returning.subscribe([{ type: 'channel.created', scope: 'workspace' }]);
    const connection = await connectAgain(returning.token);
    await until(() => t.bots.connectionsOf(returning.id)[0]?.observing);
    await returning.subscribe([]);
    await owner.rpc.channels.create({ workspaceId, name: 'while-away' });
    await returning.subscribe([{ type: 'channel.created', scope: 'workspace' }]);
    await owner.rpc.channels.create({ workspaceId, name: 'back-again' });
    await until(() => connection.received.find(({ event }) => event.seq !== null));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(connection.received).toHaveLength(1);
  });

  it('puts back a connection the registry lost', async () => {
    const kept = await startBot('Kept', { types: ['issue.assigned'] });
    await connectionsUp(kept.id, 1);
    await t.db.delete(botConnections).where(eq(botConnections.botId, kept.id));
    await t.bots.sweep();
    expect(
      await t.db
        .select({ types: botConnections.types })
        .from(botConnections)
        .where(eq(botConnections.botId, kept.id)),
    ).toEqual([{ types: ['issue.assigned'] }]);
  });

  it('sends streamed text again after a failed flush', async () => {
    const writer = await startBot('Writer');
    const channel = await room('retried', writer.id);
    let failures = 1;
    const flaky = createClient({
      url,
      token: writer.token,
      fetch: async (input, init) => {
        const request = new Request(input, init);
        if (request.url.includes('append') && failures-- > 0) throw new Error('Network down');
        return fetch(request);
      },
    });
    const stream = await streamMessage(flaky, { channelId: channel.id }, { interval: 5 });
    stream.write('Hello');
    await until(() => failures === 0 || undefined);
    stream.write(' world');
    await stream.finish();
    expect(await owner.rpc.messages.get({ messageId: stream.message.id })).toMatchObject({
      body: 'Hello world',
    });
  });

  it('closes the connection when its key is revoked', async () => {
    const revoked = await startBot('Revoked');
    const [key] = await owner.rpc.bots.keys.list({ botId: revoked.id });
    await owner.rpc.bots.keys.revoke({ botId: revoked.id, keyId: key!.id });
    await expect(revoked.serving).rejects.toMatchObject({ code: 4001 });
  });
});
