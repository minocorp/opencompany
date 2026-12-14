import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { botDeliveries, runs } from '@opencompany/db/schema';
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
          const me = await call.client!.users.me();
          await expect(call.client!.apiKeys.list()).rejects.toThrow('Only people can do this');
          const text = `You are ${me.name}`;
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

  it('closes the connection when its key is revoked', async () => {
    const revoked = await startBot('Revoked');
    const [key] = await owner.rpc.bots.keys.list({ botId: revoked.id });
    await owner.rpc.bots.keys.revoke({ botId: revoked.id, keyId: key!.id });
    await expect(revoked.serving).rejects.toMatchObject({ code: 4001 });
  });
});
