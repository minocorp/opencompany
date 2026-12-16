import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { auditLogs, calls as callsTable, events, messages } from '@opencompany/db/schema';
import { serve, type CallInvitation, type Event, type Tools } from './bot.ts';
import { createClient, openDocument } from './index.ts';
import { contentOf } from '@opencompany/editor';
import { createHarness } from '@opencompany/server/testing';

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

const rejection = async (work: Promise<unknown>) => {
  try {
    await work;
  } catch (error) {
    return error as { code: string; message: string; data?: Record<string, unknown> };
  }
  throw new Error('Expected a rejection');
};

describe('what bots can do in a workspace', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let url: string;
  let owner: Awaited<ReturnType<typeof join>>;
  let alice: Awaited<ReturnType<typeof join>>;
  let workspaceId: string;
  let accounts = 0;
  const stops: AbortController[] = [];

  async function join() {
    const person = await t.signUp(`person${++accounts}@example.com`);
    if (workspaceId) {
      const { token } = await owner.rpc.invitations.create({ workspaceId });
      await person.rpc.invitations.accept({ token });
    }
    return { ...person, id: (await person.rpc.users.me()).id };
  }

  async function makeBot(name: string, manifest: Record<string, unknown> = {}) {
    const bot = await owner.rpc.bots.create({ workspaceId, name });
    const { token } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
    const client = createClient({ url, token });
    const submitted = await client.bots.manifest.submit({
      botId: bot.id,
      manifest: { version: 1, ...manifest } as never,
    });
    if (submitted.status === 'pending')
      await owner.rpc.bots.manifest.review({
        botId: bot.id,
        manifestId: submitted.id,
        decision: 'approve',
      });
    return { id: bot.id, token, client };
  }

  async function connect(
    bot: { id: string; token: string },
    tools: Tools = {},
    invited?: (invitation: CallInvitation) => boolean,
  ) {
    const received: Event[] = [];
    const stop = new AbortController();
    stops.push(stop);
    let ready = false;
    void serve(
      { url, token: bot.token },
      {
        signal: stop.signal,
        tools,
        ...(invited && { invited }),
        onStatus: (status) => {
          if (status === 'ready') ready = true;
        },
        onError: () => {},
        handle: (event) => void received.push(event),
      },
    );
    await until(() => ready);
    await until(async () => (await owner.rpc.bots.get({ botId: bot.id })).online);
    return { received, stop };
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

  it('tells subscribed bots and browsers about reactions', async () => {
    const watcher = await makeBot('Watcher', {
      scopes: ['messages:read'],
      subscriptions: [{ type: 'reaction.added', scope: 'member_channels' }],
    });
    const channel = await room('reactions', alice.id, watcher.id);
    const { received } = await connect(watcher);
    const message = await alice.rpc.messages.send({ channelId: channel.id, body: 'Ship it?' });
    await owner.rpc.reactions.add({ messageId: message.id, emoji: '👍' });

    const reacted = await until(() => received.find((event) => event.type === 'reaction.added'));
    expect(reacted.data).toMatchObject({
      emoji: '👍',
      userId: owner.id,
      message: { id: message.id },
    });
    const seen = await owner.rpc.events.list({ workspaceId, after: 0 });
    expect(seen.find((event) => event.type === 'reaction.added')).toMatchObject({
      data: { emoji: '👍', message: { id: message.id, reactions: [{ emoji: '👍' }] } },
    });
  });

  it('lets a bot start a direct conversation only with dm:initiate, within limits', async () => {
    const quiet = await makeBot('Quiet', { scopes: ['messages:write'] });
    const denied = await rejection(
      quiet.client.channels.openDirect({ workspaceId, userIds: [alice.id] }),
    );
    expect(denied.data).toMatchObject({ scope: 'dm:initiate' });

    const greeter = await makeBot('Greeter', { scopes: ['messages:write', 'dm:initiate'] });
    const direct = await greeter.client.channels.openDirect({ workspaceId, userIds: [alice.id] });
    for (let sent = 0; sent < 20; sent++)
      await greeter.client.messages.send({ channelId: direct.id, body: `Hello ${sent}` });
    const limited = await rejection(
      greeter.client.messages.send({ channelId: direct.id, body: 'One more' }),
    );
    expect(limited.code).toBe('TOO_MANY_REQUESTS');

    await alice.rpc.messages.send({ channelId: direct.id, body: 'Hi!' });
    await greeter.client.messages.send({ channelId: direct.id, body: 'Thanks for answering' });

    const listed = await alice.rpc.bots.list({ workspaceId });
    expect(listed.find(({ id }) => id === greeter.id)?.blocked).toBe(false);
    await alice.rpc.bots.block({ botId: greeter.id });
    expect(
      (await alice.rpc.bots.list({ workspaceId })).find(({ id }) => id === greeter.id),
    ).toMatchObject({ blocked: true });
    const blocked = await rejection(
      greeter.client.messages.send({ channelId: direct.id, body: 'Still there?' }),
    );
    expect(blocked.message).toContain('turned off messages');
    await expect(
      greeter.client.channels.openDirect({ workspaceId, userIds: [alice.id] }),
    ).rejects.toThrow('turned off messages');
    await expect(greeter.client.bots.block({ botId: greeter.id })).rejects.toThrow();

    await alice.rpc.bots.unblock({ botId: greeter.id });
    await greeter.client.messages.send({ channelId: direct.id, body: 'Welcome back' });
  });

  it('fires schedules as events', async () => {
    const reminder = await makeBot('Reminder');
    await expect(
      reminder.client.schedules.set({ name: 'broken', cron: 'every day' }),
    ).rejects.toThrow('Invalid cron');
    await expect(reminder.client.schedules.set({ name: 'both' })).rejects.toThrow();
    const daily = await reminder.client.schedules.set({
      name: 'standup',
      cron: '0 9 * * 1-5',
      timeZone: 'Asia/Seoul',
      payload: { channel: 'general' },
    });
    expect(daily.nextRunAt!.getUTCHours()).toBe(0);
    await expect(owner.rpc.schedules.list({})).rejects.toThrow('Only bots have schedules');

    const { received } = await connect(reminder);
    await reminder.client.schedules.set({
      name: 'soon',
      at: new Date(Date.now() + 100),
      payload: { note: 'tea' },
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    await t.bots.sweep();
    const fired = await until(() => received.find((event) => event.type === 'schedule.fired'));
    expect(fired.data).toMatchObject({ name: 'soon', payload: { note: 'tea' } });
    const listed = await reminder.client.schedules.list({});
    expect(listed.map(({ name }) => name)).toEqual(['standup']);
    await reminder.client.schedules.delete({ name: 'standup' });
    expect(await reminder.client.schedules.list({})).toHaveLength(0);
  });

  it('replays writes that repeat an Idempotency-Key', async () => {
    const poster = await makeBot('Poster', { scopes: ['messages:write'] });
    const channel = await room('idempotency', poster.id);
    const send = (body: string) =>
      poster.client.messages.send(
        { channelId: channel.id, body },
        { context: { idempotencyKey: 'event-1:reply' } },
      );
    const first = await send('Done');
    const again = await send('Done');
    expect(again.id).toBe(first.id);
    expect(again.createdAt).toBeInstanceOf(Date);
    const stored = await t.db
      .select({ id: messages.id })
      .from(messages)
      .where(eq(messages.channelId, channel.id));
    expect(stored).toHaveLength(1);
    const misuse = await rejection(send('Different'));
    expect(misuse.code).toBe('UNPROCESSABLE_CONTENT');
  });

  it('limits how fast and how much a bot calls the API, and counts it', async () => {
    const busy = await makeBot('Busy');
    // Well past the burst of 100, so the refill of 20 a second cannot keep up even on a slow machine.
    const results = await Promise.allSettled(
      Array.from({ length: 300 }, () => busy.client.users.me()),
    );
    const throttled = results.flatMap((result) =>
      result.status === 'rejected' ? [result.reason as { code: string }] : [],
    );
    expect(throttled).toContainEqual(expect.objectContaining({ code: 'TOO_MANY_REQUESTS' }));

    const metered = await makeBot('Metered');
    await owner.rpc.bots.update({ botId: metered.id, limits: { apiCallsPerDay: 3 } });
    await metered.client.users.me();
    await metered.client.users.me();
    const exhausted = await rejection(metered.client.users.me());
    expect(exhausted.data).toMatchObject({ quota: 'apiCallsPerDay' });
    const usage = await owner.rpc.bots.usage({ botId: metered.id, days: 1 });
    expect(usage).toMatchObject([{ apiCalls: 3 }]);
    expect((await owner.rpc.bots.get({ botId: metered.id })).limits).toEqual({
      apiCallsPerDay: 3,
      concurrentRuns: null,
      voiceMinutesPerDay: null,
    });
    await expect(
      metered.client.bots.update({ botId: metered.id, limits: { apiCallsPerDay: null } }),
    ).rejects.toThrow();
  });

  it('caps how many runs a bot has at once', async () => {
    const worker = await makeBot('Worker', { scopes: ['messages:write'] });
    const channel = await room('runs', worker.id);
    await owner.rpc.bots.update({ botId: worker.id, limits: { concurrentRuns: 1 } });
    const run = await worker.client.runs.start({ channelId: channel.id, title: 'First' });
    const second = await rejection(worker.client.runs.start({ channelId: channel.id }));
    expect(second.data).toMatchObject({ quota: 'concurrentRuns' });
    await worker.client.runs.update({ runId: run.id, status: 'completed' });
    await worker.client.runs.start({ channelId: channel.id, title: 'Second' });
    const usage = await owner.rpc.bots.usage({ botId: worker.id, days: 1 });
    expect(usage[0]).toMatchObject({ runs: 2 });
  });

  it('skips what a cursor left over a week behind, and keeps what is newer', async () => {
    const follower = await makeBot('Follower', {
      scopes: ['messages:read'],
      subscriptions: [{ type: 'message.created', scope: 'member_channels' }],
    });
    const channel = await room('archive', follower.id);
    const first = await connect(follower);
    first.stop.abort();
    await until(async () => !(await owner.rpc.bots.get({ botId: follower.id })).online);
    await owner.rpc.messages.send({ channelId: channel.id, body: 'Old news' });
    await t.db
      .update(events)
      .set({ createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) })
      .where(eq(events.workspaceId, workspaceId));
    await owner.rpc.messages.send({ channelId: channel.id, body: 'Recent news' });

    const second = await connect(follower);
    await owner.rpc.messages.send({ channelId: channel.id, body: 'Fresh news' });
    const fresh = await until(() =>
      second.received.find(
        (event) => event.type === 'message.created' && event.data.message.body === 'Fresh news',
      ),
    );
    expect(fresh).toBeDefined();
    expect(
      second.received.some(
        (event) => event.type === 'message.created' && event.data.message.body === 'Recent news',
      ),
    ).toBe(true);
    expect(
      second.received.some(
        (event) => event.type === 'message.created' && event.data.message.body === 'Old news',
      ),
    ).toBe(false);
    const skipped = await t.db
      .select({ target: auditLogs.target })
      .from(auditLogs)
      .where(
        and(eq(auditLogs.botId, follower.id), inArray(auditLogs.action, ['bots.eventsSkipped'])),
      );
    expect(skipped).toHaveLength(1);
  });

  it('edits a document live, block by block, without undoing what people type', async () => {
    const writer = await makeBot('Writer', { scopes: ['documents:read', 'documents:write'] });
    const page = await owner.rpc.documents.create({
      workspaceId,
      title: 'Plan',
      markdown: '# Plan\n\nShip the beta on Friday.\n\nOpen questions go here.',
    });
    const session = await openDocument({ url, token: writer.token }, page.id);
    expect(session.writable).toBe(true);
    expect(session.read()).toBe('# Plan\n\nShip the beta on Friday.\n\nOpen questions go here.');
    const [heading, ship] = session.blocks();
    expect(heading).toMatchObject({ type: 'heading', markdown: '# Plan' });

    await t.collaboration.edit(page.id, owner.id, (document) => {
      const fragment = document.getXmlFragment('default');
      const last = fragment.get(2) as import('yjs').XmlElement;
      (last.get(0) as import('yjs').XmlText).insert(0, 'Owner: ');
    });
    await until(() => session.read().includes('Owner: Open questions'));

    session.edit([{ find: 'on Friday', replace: 'on **Monday**' }]);
    expect(() => session.edit([{ find: 'nowhere', replace: 'x' }])).toThrow('Could not find');
    const added = session.insert('- [ ] Write the notes\n- [ ] Tell the team', { after: ship!.id });
    expect(added).toHaveLength(1);
    session.focus(added[0]!);
    session.edit([{ find: 'Tell the team', replace: 'Tell everyone' }], { suggest: true });
    expect(session.read()).toContain('{--Tell the team--}{++Tell everyone++}');
    await session.close();

    await t.collaboration.settle(page.id);
    const saved = await owner.rpc.documents.get({ documentId: page.id });
    expect(saved.markdown).toBe(
      '# Plan\n\nShip the beta on **Monday**.\n\n- [ ] Write the notes\n- [ ] {--Tell the team--}{++Tell everyone++}\n\nOwner: Open questions go here.',
    );

    const watcher = await t.collaboration.hocuspocus.openDirectConnection(page.id, {
      userId: owner.id,
    });
    expect(JSON.stringify(contentOf(watcher.document!))).toContain(
      JSON.stringify({ type: 'insertion', attrs: { by: writer.id } }),
    );
    await watcher.disconnect();

    const reader = await makeBot('Reader', { scopes: ['documents:read'] });
    const readOnly = await openDocument({ url, token: reader.token }, page.id);
    expect(readOnly.writable).toBe(false);
    expect(() => readOnly.insert('Hi')).toThrow('documents:write');
    await readOnly.close();

    const stranger = await makeBot('Stranger');
    await expect(
      openDocument({ url, token: stranger.token }, page.id, { timeout: 2000 }),
    ).rejects.toThrow();
  });

  it('joins calls it is invited to, while people stay in control', async () => {
    const voice = await makeBot('Voice', { scopes: ['calls:join', 'messages:read'] });
    const shy = await makeBot('Shy', { scopes: ['calls:join'] });
    const invitations: CallInvitation[] = [];
    const { received } = await connect(voice, {}, (invitation) => {
      invitations.push(invitation);
      return true;
    });
    await connect(shy, {}, () => false);
    const channel = await room('standup', alice.id, voice.id, shy.id);
    const call = await owner.rpc.calls.start({ channelId: channel.id });
    await t.callKeeper.apply({ type: 'joined', callId: call.id, userId: owner.id });
    await t.callKeeper.apply({ type: 'joined', callId: call.id, userId: alice.id });

    expect(await owner.rpc.calls.inviteBot({ callId: call.id, botId: voice.id })).toEqual({
      status: 'accepted',
    });
    expect(invitations[0]).toMatchObject({
      callId: call.id,
      channelId: channel.id,
      invitedBy: { id: owner.id, kind: 'human' },
    });
    expect(await owner.rpc.calls.inviteBot({ callId: call.id, botId: shy.id })).toEqual({
      status: 'declined',
    });
    expect((await owner.rpc.calls.get({ callId: call.id })).bots).toEqual([
      { botId: voice.id, name: 'Voice', invitedBy: owner.id, listening: true, muted: false },
    ]);

    const joined = await voice.client.calls.join({ callId: call.id });
    expect(joined).toEqual({ url: expect.any(String), token: `${call.id}:${voice.id}` });
    expect(t.media.tokens.at(-1)).toMatchObject({
      userId: voice.id,
      permissions: { listening: true, muted: false },
    });
    await t.callKeeper.apply({ type: 'joined', callId: call.id, userId: voice.id });
    const seen = await alice.rpc.calls.get({ callId: call.id });
    expect(seen.participants.find(({ userId }) => userId === voice.id)).toMatchObject({
      bot: true,
      present: true,
    });

    await voice.client.calls.transcripts.append({
      callId: call.id,
      segments: [
        {
          segmentId: 's1',
          speakerId: alice.id,
          text: 'Ship it',
          final: false,
          startedAt: new Date(),
        },
      ],
    });
    await voice.client.calls.transcripts.append({
      callId: call.id,
      segments: [
        {
          segmentId: 's1',
          speakerId: alice.id,
          text: 'Ship it on Monday',
          final: true,
          startedAt: new Date(),
        },
      ],
    });
    expect(await alice.rpc.calls.transcripts.list({ callId: call.id })).toMatchObject([
      { segmentId: 's1', speakerName: 'person2', text: 'Ship it on Monday', final: true },
    ]);
    expect((await alice.rpc.calls.get({ callId: call.id })).transcribing).toBe(true);

    await alice.rpc.calls.updateBot({ callId: call.id, botId: voice.id, listening: false });
    expect(t.media.permits.at(-1)).toEqual({
      callId: call.id,
      userId: voice.id,
      permissions: { listening: false, muted: false },
    });
    const deaf = await rejection(
      voice.client.calls.transcripts.append({
        callId: call.id,
        segments: [
          { segmentId: 's2', speakerId: null, text: 'x', final: true, startedAt: new Date() },
        ],
      }),
    );
    expect(deaf.message).toBe('Listening is turned off for this bot');
    await rejection(
      voice.client.calls.updateBot({ callId: call.id, botId: voice.id, listening: true }),
    );

    await alice.rpc.calls.removeBot({ callId: call.id, botId: voice.id });
    const removed = await rejection(voice.client.calls.join({ callId: call.id }));
    expect(removed.message).toBe('Someone removed this bot from the call');
    expect((await owner.rpc.calls.get({ callId: call.id })).bots).toEqual([]);

    expect(await owner.rpc.calls.inviteBot({ callId: call.id, botId: voice.id })).toEqual({
      status: 'accepted',
    });
    await voice.client.calls.join({ callId: call.id });
    await t.callKeeper.apply({ type: 'joined', callId: call.id, userId: voice.id });
    t.media.rooms.set(call.id, new Set([voice.id]));
    await t.db
      .update(callsTable)
      .set({ startedAt: new Date(Date.now() - 120_000) })
      .where(eq(callsTable.id, call.id));
    await t.callKeeper.reconcile();
    expect((await owner.rpc.calls.get({ callId: call.id })).endedAt).toBeNull();
    await t.callKeeper.reconcile(new Date(Date.now() + 61_000));
    expect((await owner.rpc.calls.get({ callId: call.id })).endedAt).not.toBeNull();
    const ended = await until(() => received.find((event) => event.type === 'call.ended'));
    expect(ended).toMatchObject({ data: { call: { id: call.id }, transcribed: true } });
  });

  it('shows approved apps in messages and on its home, and takes their tool calls', async () => {
    const html = '<!doctype html><html><body><button>Roll back</button></body></html>';
    const dashboard = await makeBot('Dashboard', {
      scopes: ['messages:write'],
      resources: [
        {
          uri: 'ui://dashboard/main',
          text: html,
          csp: { connectDomains: ['https://api.example.com'] },
        },
      ],
      home: { resourceUri: 'ui://dashboard/main' },
      tools: [
        {
          name: 'refresh',
          description: 'Reload the numbers',
          surfaces: ['app'],
          _meta: { ui: { resourceUri: 'ui://dashboard/main' } },
        },
      ],
    });
    const calls: { tool: string; context: unknown }[] = [];
    await connect(dashboard, {
      refresh: (call) => {
        calls.push({ tool: call.tool, context: call.context });
        return { structuredContent: { deploys: 3 } };
      },
    });
    const channel = await room('ops', alice.id, dashboard.id);

    const stray = await rejection(
      dashboard.client.messages.send({
        channelId: channel.id,
        body: 'Deploys',
        app: { resourceUri: 'ui://dashboard/other' },
      }),
    );
    expect(stray.message).toBe(
      'ui://dashboard/other is not one of the resources in your approved manifest',
    );
    const sent = await dashboard.client.messages.send({
      channelId: channel.id,
      body: 'Deploys this week',
      app: {
        resourceUri: 'ui://dashboard/main',
        toolResult: { structuredContent: { deploys: 2 } },
      },
    });
    expect((await alice.rpc.messages.get({ messageId: sent.id })).app).toEqual({
      resourceUri: 'ui://dashboard/main',
      toolInput: null,
      toolResult: { structuredContent: { deploys: 2 } },
    });
    expect(
      await alice.rpc.bots.resource({ botId: dashboard.id, uri: 'ui://dashboard/main' }),
    ).toEqual({
      uri: 'ui://dashboard/main',
      text: html,
      csp: { connectDomains: ['https://api.example.com'], resourceDomains: [], frameDomains: [] },
    });
    const listed = await alice.rpc.bots.list({ workspaceId });
    expect(listed.find(({ id }) => id === dashboard.id)?.home).toBe('ui://dashboard/main');

    const fromMessage = await alice.rpc.tools.invoke({
      botId: dashboard.id,
      tool: 'refresh',
      surface: 'app',
      arguments: {},
      context: { messageId: sent.id },
    });
    expect(fromMessage).toMatchObject({
      status: 'completed',
      result: { structuredContent: { deploys: 3 } },
    });
    const fromHome = await alice.rpc.tools.invoke({
      botId: dashboard.id,
      tool: 'refresh',
      surface: 'app',
      arguments: {},
      context: { home: true },
    });
    expect(fromHome.status).toBe('completed');
    expect(calls).toEqual([
      {
        tool: 'refresh',
        context: expect.objectContaining({ messageId: sent.id, channelId: channel.id }),
      },
      { tool: 'refresh', context: expect.objectContaining({ home: true }) },
    ]);

    const outsider = await t.signUp('outsider-apps@example.com');
    await rejection(
      outsider.rpc.bots.resource({ botId: dashboard.id, uri: 'ui://dashboard/main' }),
    );
  });

  it('offers bot tools to MCP clients and waits for deferred answers', async () => {
    const helper = await makeBot('Deploy Bot', {
      resources: [{ uri: 'ui://deploy/status', text: '<p>Status</p>' }],
      tools: [
        {
          name: 'rollback',
          description: 'Roll back a service',
          surfaces: ['mcp'],
          _meta: { ui: { resourceUri: 'ui://deploy/status' } },
          inputSchema: {
            type: 'object',
            properties: { service: { type: 'string' } },
            required: ['service'],
          },
        },
      ],
    });
    await connect(helper, {
      async rollback(call) {
        await call.defer();
        await new Promise((resolve) => setTimeout(resolve, 50));
        return `Rolled back ${String(call.arguments.service)} for ${call.user!.name}`;
      },
    });
    const { token } = await alice.rpc.apiKeys.create({ name: 'agent' });
    const mcp = await t.connectMcp(token);
    const { tools } = await mcp.listTools();
    const appUri = `ui://${helper.id}/deploy/status`;
    expect(tools.find((tool) => tool.name === 'deploy-bot.rollback')).toMatchObject({
      description: expect.stringContaining('Roll back a service'),
      _meta: { ui: { resourceUri: appUri } },
    });
    expect((await mcp.readResource({ uri: appUri })).contents).toEqual([
      {
        uri: appUri,
        mimeType: 'text/html;profile=mcp-app',
        text: '<p>Status</p>',
        _meta: { ui: { csp: { connectDomains: [], resourceDomains: [], frameDomains: [] } } },
      },
    ]);
    const result = await mcp.callTool({
      name: 'deploy-bot.rollback',
      arguments: { service: 'api' },
    });
    expect(result.content).toEqual([{ type: 'text', text: 'Rolled back api for person2' }]);
    await mcp.close();
  });
});
