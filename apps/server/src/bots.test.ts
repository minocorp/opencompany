import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import {
  createServer as createSocketServer,
  type AddressInfo,
  type LookupFunction,
} from 'node:net';
import { and, eq, ne, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import {
  apiKeys,
  auditLogs,
  botCalls,
  botDeliveries,
  botUsage,
  messages,
  runs,
} from '@opencompany/db/schema';
import { createMeter } from './bots/meter.ts';
import { postTo } from './bots/post.ts';
import type { Signal } from './live/live.ts';
import { createHarness, origin, type Harness, type Member } from './testing/harness.ts';

describe('bots and webhooks', () => {
  let t: Harness;
  let owner: Member;
  let alice: Member;
  let workspaceId: string;

  async function createBot(name: string, webhookUrl: string | null = null) {
    const bot = await owner.rpc.bots.create({ workspaceId, name });
    const { token } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
    const details = await owner.rpc.bots.update({ botId: bot.id, webhookUrl });
    return { ...details, token, rpc: t.client({ authorization: `Bearer ${token}` }) };
  }

  async function room(name: string, ...memberIds: string[]) {
    const channel = await owner.rpc.channels.create({ workspaceId, name });
    for (const userId of memberIds)
      await owner.rpc.channels.addMember({ channelId: channel.id, userId });
    return channel;
  }

  const deliveredTo = (url: string, type = 'message.created') =>
    t.received
      .filter((request) => request.url === url)
      .map((request) => JSON.parse(request.body) as Record<string, any>)
      .filter((frame) => frame.type === type);

  beforeAll(async () => {
    t = await createHarness();
    const founder = await t.signUp('owner@example.com');
    owner = { ...founder, ...(await founder.rpc.users.me()) };
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    alice = await t.join(owner, workspaceId);
  });

  describe('webhooks', () => {
    it('posts plain text to its channel as itself', async () => {
      const channel = await room('alerts', alice.id);
      const { webhook, url } = await owner.rpc.webhooks.create({
        channelId: channel.id,
        name: 'Uptime',
      });

      const response = await t.fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: `Site is down <@${alice.id}>` }),
      });
      expect(response.status).toBe(201);

      const [message] = await alice.rpc.messages.list({ channelId: channel.id });
      expect(message).toMatchObject({
        authorId: null,
        webhook: { id: webhook.id, name: 'Uptime', avatarUrl: null },
        body: `Site is down <@${alice.id}>`,
        mentions: [alice.id],
      });
    });

    it('lets one post use another name and picture', async () => {
      const channel = await room('deploys');
      const { url } = await owner.rpc.webhooks.create({ channelId: channel.id, name: 'CI' });
      await t.fetch(url, {
        method: 'POST',
        body: JSON.stringify({
          text: 'Deployed',
          name: 'Release',
          avatarUrl: 'https://example.com/release.png',
        }),
      });
      const [message] = await owner.rpc.messages.list({ channelId: channel.id });
      expect(message?.webhook).toMatchObject({
        name: 'Release',
        avatarUrl: 'https://example.com/release.png',
      });
    });

    it('rejects bad payloads, replaced urls and deleted webhooks', async () => {
      const channel = await room('builds');
      const { webhook, url } = await owner.rpc.webhooks.create({
        channelId: channel.id,
        name: 'Builds',
      });
      const post = (target: string, body: unknown) =>
        t.fetch(target, { method: 'POST', body: JSON.stringify(body) });

      expect((await post(url, { content: 'hi' })).status).toBe(400);
      const replaced = await owner.rpc.webhooks.regenerate({ webhookId: webhook.id });
      expect((await post(url, { text: 'old' })).status).toBe(404);
      expect((await post(replaced.url, { text: 'new' })).status).toBe(201);

      await owner.rpc.webhooks.delete({ webhookId: webhook.id });
      expect((await post(replaced.url, { text: 'gone' })).status).toBe(404);
      expect(await owner.rpc.webhooks.list({ channelId: channel.id })).toEqual([]);
      const [message] = await owner.rpc.messages.list({ channelId: channel.id });
      expect(message).toMatchObject({ body: 'new', webhook: { name: 'Builds' } });
    });

    it('is managed only by the channel creator and admins', async () => {
      const channel = await room('ops', alice.id);
      await expect(
        alice.rpc.webhooks.create({ channelId: channel.id, name: 'Mine' }),
      ).rejects.toThrow('Only the channel creator');
      const own = await alice.rpc.channels.create({ workspaceId, name: 'alice-room' });
      await expect(
        alice.rpc.webhooks.create({ channelId: own.id, name: 'Mine' }),
      ).resolves.toMatchObject({ webhook: { name: 'Mine' } });
    });
  });

  describe('manifests', () => {
    it('applies changes that widen nothing right away', async () => {
      const bot = await createBot('Plain');
      const submitted = await bot.rpc.bots.manifest.submit({
        botId: bot.id,
        manifest: { version: 1, tools: [{ name: 'ping', description: 'Answers pong' }] },
      });
      expect(submitted).toMatchObject({ status: 'approved', version: 1, escalations: [] });
      const audited = await t.db.select().from(auditLogs).where(eq(auditLogs.botId, bot.id));
      expect(audited).toContainEqual(
        expect.objectContaining({
          action: 'bots.manifest.approved',
          target: { manifestId: submitted.id, automatic: true },
        }),
      );
      const again = await bot.rpc.bots.manifest.submit({
        botId: bot.id,
        manifest: { version: 1, tools: [{ name: 'ping', description: 'Answers pong' }] },
      });
      expect(again.id).toBe(submitted.id);
    });

    it('waits for an admin before a bot gets more access', async () => {
      const bot = await createBot('Planner');
      const channel = await room('planning', bot.id);
      const [team] = await owner.rpc.teams.list({ workspaceId });
      const createIssue = () =>
        bot.rpc.issues.create({ teamId: team!.id, title: 'Plan the launch' });
      await expect(createIssue()).rejects.toMatchObject({
        code: 'FORBIDDEN',
        data: { scope: 'issues:write' },
      });

      const submitted = await bot.rpc.bots.manifest.submit({
        botId: bot.id,
        manifest: { version: 1, scopes: ['issues:read', 'issues:write'] },
      });
      expect(submitted.status).toBe('pending');
      expect(submitted.escalations).toEqual([
        { kind: 'scope', scope: 'issues:read' },
        { kind: 'scope', scope: 'issues:write' },
      ]);
      await expect(createIssue()).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(
        alice.rpc.bots.manifest.review({
          botId: bot.id,
          manifestId: submitted.id,
          decision: 'approve',
        }),
      ).rejects.toThrow();

      const reviewed = await owner.rpc.bots.manifest.review({
        botId: bot.id,
        manifestId: submitted.id,
        decision: 'approve',
      });
      expect(reviewed.manifest).toMatchObject({ id: submitted.id, status: 'approved' });
      const issue = await createIssue();
      expect(issue.title).toBe('Plan the launch');
      const audited = await t.db.select().from(auditLogs).where(eq(auditLogs.botId, bot.id));
      expect(audited.map(({ action }) => action)).toEqual(
        expect.arrayContaining([
          'bots.manifest.submitted',
          'bots.manifest.approved',
          'issues.create',
        ]),
      );
      expect(channel.id).toBeTruthy();
    });

    it('rejects tools a person could not fill in', async () => {
      const bot = await createBot('Broken');
      await expect(
        bot.rpc.bots.manifest.submit({
          botId: bot.id,
          manifest: {
            version: 1,
            tools: [
              {
                name: 'deploy',
                inputSchema: {
                  type: 'object',
                  properties: { target: { type: 'object', properties: {} } },
                },
              },
            ],
          },
        }),
      ).rejects.toMatchObject({
        data: {
          issues: [
            expect.objectContaining({
              message: expect.stringContaining('Slash tools take up to 10'),
            }),
          ],
        },
      });
    });

    it('keeps bots away from what only people do', async () => {
      const bot = await createBot('Sneaky');
      await expect(bot.rpc.invitations.create({ workspaceId })).rejects.toThrow(
        'Only people can do this',
      );
      await expect(bot.rpc.users.updateProfile({ name: 'Renamed' })).rejects.toThrow(
        'Only people can do this',
      );
      await expect(bot.rpc.users.removeAvatar()).rejects.toThrow('Only people can do this');
      expect((await bot.rpc.users.me()).name).toBe('Sneaky');
    });

    it('keeps a record of who replaced the event secret', async () => {
      const bot = await createBot('Secretive', 'https://bots.example.com/secretive');
      const replaced = await owner.rpc.bots.regenerateSecret({ botId: bot.id });
      expect(replaced.webhookSecret).not.toBe(bot.webhookSecret);
      const audited = await t.db.select().from(auditLogs).where(eq(auditLogs.botId, bot.id));
      expect(audited).toContainEqual(
        expect.objectContaining({ action: 'bots.secret.regenerated', actorId: owner.id }),
      );
    });

    it('notes when a key was used at most once an hour', async () => {
      const bot = await createBot('Counted');
      const lastUsed = async () => {
        const [key] = await t.db
          .select({ at: apiKeys.lastUsedAt })
          .from(apiKeys)
          .where(eq(apiKeys.userId, bot.id));
        return key!.at;
      };
      await bot.rpc.users.me();
      const first = await lastUsed();
      expect(first).toBeInstanceOf(Date);
      await bot.rpc.users.me();
      expect(await lastUsed()).toEqual(first);
      await t.db
        .update(apiKeys)
        .set({ lastUsedAt: new Date(Date.now() - 2 * 3600_000) })
        .where(eq(apiKeys.userId, bot.id));
      await bot.rpc.users.me();
      expect((await lastUsed())!.getTime()).toBeGreaterThan(Date.now() - 60_000);
    });
  });

  describe('webhook delivery', () => {
    it('sends signed mentions to the webhook while the bot is not connected', async () => {
      const url = 'https://bots.example.com/helper';
      const helper = await createBot('Helper', url);
      const channel = await room('general', alice.id, helper.id);
      await alice.rpc.messages.send({ channelId: channel.id, body: `hey <@${helper.id}>` });
      await t.announce.idle();

      const request = t.received.find(
        (entry) => entry.url === url && entry.body.includes('"message.created"'),
      );
      expect(request).toBeDefined();
      const { t: timestamp, v1: signature } = Object.fromEntries(
        new Headers(request!.headers)
          .get('opencompany-signature')!
          .split(',')
          .map((part) => part.split('=')),
      );
      expect(signature).toBe(
        createHmac('sha256', helper.webhookSecret!)
          .update(`${timestamp}.${request!.body}`)
          .digest('hex'),
      );
      expect(JSON.parse(request!.body)).toMatchObject({
        op: 'event',
        type: 'message.created',
        actor: { id: alice.id, kind: 'human' },
        data: { reasons: ['mention'], message: { body: `hey <@${helper.id}>` } },
      });
    });

    it('retries failures and lets admins see and resend them', async () => {
      const url = 'https://bots.example.com/fail';
      const flaky = await createBot('Flaky', url);
      const channel = await room('flaky', alice.id, flaky.id);
      await alice.rpc.messages.send({ channelId: channel.id, body: `<@${flaky.id}> ping` });
      await t.announce.idle();
      expect(deliveredTo(url)).toHaveLength(1);

      const [delivery] = await t.db
        .select()
        .from(botDeliveries)
        .where(and(eq(botDeliveries.botId, flaky.id), eq(botDeliveries.type, 'message.created')));
      expect(delivery).toMatchObject({ status: 'pending', attempts: 1 });
      await t.db
        .update(botDeliveries)
        .set({ status: 'failed' })
        .where(eq(botDeliveries.id, delivery!.id));

      const summary = await owner.rpc.bots.deliveries.summary({ botId: flaky.id });
      expect(summary.failed).toMatchObject([{ id: delivery!.id, type: 'message.created' }]);
      await owner.rpc.bots.deliveries.retry({ botId: flaky.id, deliveryId: delivery!.id });
      await t.bots.idle();
      expect(deliveredTo(url)).toHaveLength(2);
      await owner.rpc.bots.deliveries.discard({ botId: flaky.id, deliveryId: delivery!.id });
      const after = await owner.rpc.bots.deliveries.summary({ botId: flaky.id });
      expect(after.failed.some(({ id }) => id === delivery!.id)).toBe(false);
    });

    it('stops bots from waking each other unless they ask to', async () => {
      const url = 'https://bots.example.com/listener';
      const listener = await createBot('Listener', url);
      const talker = await createBot('Talker');
      const channel = await room('bots', listener.id, talker.id);
      await talker.rpc.messages.send({ channelId: channel.id, body: `<@${listener.id}> hi` });
      await t.announce.idle();
      expect(deliveredTo(url)).toHaveLength(0);

      await listener.rpc.bots.manifest.submit({
        botId: listener.id,
        manifest: { version: 1, acceptBots: true },
      });
      await talker.rpc.messages.send({ channelId: channel.id, body: `<@${listener.id}> again` });
      await t.announce.idle();
      expect(deliveredTo(url)).toHaveLength(1);
    });

    it('answers tool calls from the webhook body', async () => {
      const url = 'https://bots.example.com/tools';
      const tooling = await createBot('Tooling', url);
      await tooling.rpc.bots.manifest.submit({
        botId: tooling.id,
        manifest: {
          version: 1,
          tools: [
            {
              name: 'echo',
              inputSchema: {
                type: 'object',
                properties: { text: { type: 'string' } },
                required: ['text'],
              },
            },
          ],
        },
      });
      const channel = await room('tools', alice.id, tooling.id);
      t.responders.set(url, (frame: any) =>
        Response.json({
          result: { content: [{ type: 'text', text: `echo ${frame.data.arguments.text}` }] },
        }),
      );
      const outcome = await alice.rpc.tools.invoke({
        botId: tooling.id,
        tool: 'echo',
        surface: 'slash',
        arguments: { text: 'hi' },
        context: { channelId: channel.id },
      });
      expect(outcome).toMatchObject({
        status: 'completed',
        result: { content: [{ text: 'echo hi' }] },
      });
      await t.bots.idle();
      expect(await alice.rpc.ephemerals.list({ channelId: channel.id })).toMatchObject([
        { body: 'echo hi', toolUse: { tool: 'echo', userId: alice.id } },
      ]);
      await expect(
        alice.rpc.tools.invoke({
          botId: tooling.id,
          tool: 'echo',
          surface: 'slash',
          arguments: {},
          context: { channelId: channel.id },
        }),
      ).rejects.toThrow();
    });

    it('says when a bot cannot be reached', async () => {
      const silent = await createBot('Silent');
      await silent.rpc.bots.manifest.submit({
        botId: silent.id,
        manifest: { version: 1, tools: [{ name: 'noop' }] },
      });
      const channel = await room('quiet', alice.id, silent.id);
      const outcome = await alice.rpc.tools.invoke({
        botId: silent.id,
        tool: 'noop',
        surface: 'slash',
        context: { channelId: channel.id },
      });
      expect(outcome.status).toBe('offline');
    });
  });

  describe('between bots and workspaces', () => {
    it('offers issue tools only from bots of the same workspace', async () => {
      const stranger = await t.signUp('stranger@example.com');
      const other = await stranger.rpc.workspaces.create({ name: 'Other', slug: 'other' });
      const foreign = await stranger.rpc.bots.create({ workspaceId: other.id, name: 'Foreign' });
      const { token } = await stranger.rpc.bots.keys.create({ botId: foreign.id, name: 'default' });
      const url = 'https://bots.example.com/foreign';
      await stranger.rpc.bots.update({ botId: foreign.id, webhookUrl: url });
      await t.client({ authorization: `Bearer ${token}` }).bots.manifest.submit({
        botId: foreign.id,
        manifest: { version: 1, tools: [{ name: 'triage', surfaces: ['issue_action'] }] },
      });
      t.responders.set(url, () => Response.json({ result: { content: [] } }));
      const [team] = await owner.rpc.teams.list({ workspaceId });
      const issue = await owner.rpc.issues.create({ teamId: team!.id, title: 'Triage me' });

      await expect(
        owner.rpc.tools.invoke({
          botId: foreign.id,
          tool: 'triage',
          surface: 'issue_action',
          context: { issueId: issue.id },
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      expect(t.received.some((request) => request.url === url)).toBe(false);
    });

    it('lets only the called bot answer a tool call', async () => {
      const url = 'https://bots.example.com/later';
      const later = await createBot('Later', url);
      await later.rpc.bots.manifest.submit({
        botId: later.id,
        manifest: { version: 1, tools: [{ name: 'report' }] },
      });
      t.responders.set(url, () => Response.json({ defer: true }));
      const channel = await room('later', alice.id, later.id);
      const outcome = await alice.rpc.tools.invoke({
        botId: later.id,
        tool: 'report',
        surface: 'slash',
        context: { channelId: channel.id },
      });
      expect(outcome.status).toBe('deferred');

      const forger = await createBot('Forger');
      const instance = await t.startInstance();
      const base = await instance.listen();
      const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/gateway?v=1`, [
        'opencompany.v1',
        `bearer.${forger.token}`,
      ]);
      try {
        await new Promise<void>((resolve, reject) => {
          socket.addEventListener('message', () => resolve(), { once: true });
          socket.addEventListener('error', () => reject(new Error('No gateway')), { once: true });
        });
        socket.send(
          JSON.stringify({
            op: 'respond',
            id: outcome.callId,
            result: { content: [{ type: 'text', text: 'Forged' }] },
          }),
        );
        await new Promise((resolve) => setTimeout(resolve, 300));
        const [call] = await t.db
          .select({ status: botCalls.status })
          .from(botCalls)
          .where(eq(botCalls.id, outcome.callId));
        expect(call?.status).toBe('deferred');
      } finally {
        socket.close();
        await instance.lifecycle.shutdown();
      }
    });
  });

  describe('the delivery queue', () => {
    it('skips events whose lease it lost while posting others', async () => {
      const url = 'https://bots.example.com/slow';
      const slow = await createBot('Slow', url);
      t.responders.set(url, (frame) => {
        const { id } = frame as { id: string };
        void t.db
          .update(botDeliveries)
          .set({ leaseHolder: 'elsewhere' })
          .where(and(eq(botDeliveries.botId, slow.id), ne(botDeliveries.id, id)))
          .execute();
        return new Response(null, { status: 204 });
      });
      await t.bots.enqueue(
        ['first', 'second'].map((name) => ({
          botId: slow.id,
          type: 'schedule.fired',
          data: { name },
          actorId: null,
        })),
      );
      await t.bots.idle();
      t.responders.delete(url);
      expect(deliveredTo(url, 'schedule.fired')).toHaveLength(1);
      const [left] = await t.db
        .select()
        .from(botDeliveries)
        .where(and(eq(botDeliveries.botId, slow.id), eq(botDeliveries.type, 'schedule.fired')));
      expect(left).toMatchObject({ status: 'leased', leaseHolder: 'elsewhere' });
    });

    it('holds events for a bot at its run limit without counting an attempt', async () => {
      const url = 'https://bots.example.com/busy';
      const busy = await createBot('Busy', url);
      await owner.rpc.bots.update({ botId: busy.id, limits: { concurrentRuns: 1 } });
      const channel = await room('busy', alice.id, busy.id);
      await busy.rpc.runs.start({ channelId: channel.id });
      await alice.rpc.messages.send({ channelId: channel.id, body: `<@${busy.id}> one more` });
      await t.announce.idle();
      expect(deliveredTo(url)).toHaveLength(0);
      const [held] = await t.db
        .select()
        .from(botDeliveries)
        .where(and(eq(botDeliveries.botId, busy.id), eq(botDeliveries.type, 'message.created')));
      expect(held).toMatchObject({ status: 'pending', attempts: 0 });
      expect(held!.availableAt.getTime()).toBeGreaterThan(Date.now());
    });

    it('turns tool calls away while the bot runs as many runs as it may', async () => {
      const url = 'https://bots.example.com/capped';
      const capped = await createBot('Capped', url);
      await capped.rpc.bots.manifest.submit({
        botId: capped.id,
        manifest: { version: 1, tools: [{ name: 'report' }] },
      });
      await owner.rpc.bots.update({ botId: capped.id, limits: { concurrentRuns: 1 } });
      const channel = await room('capped', alice.id, capped.id);
      await capped.rpc.runs.start({ channelId: channel.id });
      await expect(
        alice.rpc.tools.invoke({
          botId: capped.id,
          tool: 'report',
          surface: 'slash',
          context: { channelId: channel.id },
        }),
      ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS', data: { quota: 'concurrentRuns' } });
      expect(await t.db.select().from(botCalls).where(eq(botCalls.botId, capped.id))).toEqual([]);
      expect(await t.db.select().from(runs).where(eq(runs.botId, capped.id))).toHaveLength(1);
    });

    it('drops failed events after a week', async () => {
      const dropped = await createBot('Dropped');
      const day = 24 * 3600_000;
      await t.db.insert(botDeliveries).values(
        [8, 1].map((days) => ({
          botId: dropped.id,
          type: 'message.created',
          data: {},
          status: 'failed' as const,
          createdAt: new Date(Date.now() - days * day),
        })),
      );
      await t.bots.sweep();
      const left = await t.db
        .select({ createdAt: botDeliveries.createdAt })
        .from(botDeliveries)
        .where(eq(botDeliveries.botId, dropped.id));
      expect(left).toHaveLength(1);
      expect(left[0]!.createdAt.getTime()).toBeGreaterThan(Date.now() - 2 * day);
    });

    it('keeps usage it could not save for the next flush', async () => {
      const metered = await createBot('Metered');
      const meter = createMeter(t.db);
      meter.count(metered.id, 'events', 3);
      await t.db.execute(
        sql`alter table bot_usage add constraint refuse_usage check (events < 0) not valid`,
      );
      try {
        await expect(meter.flush()).rejects.toThrow();
      } finally {
        await t.db.execute(sql`alter table bot_usage drop constraint refuse_usage`);
      }
      await meter.flush();
      const [usage] = await t.db.select().from(botUsage).where(eq(botUsage.botId, metered.id));
      expect(usage).toMatchObject({ events: 3 });
    });
  });

  describe('event URLs', () => {
    it('keeps them on public addresses unless the server allows private ones', async () => {
      const local = await createBot('Local');
      const strict = await t.startInstance({ botEventUrls: 'public' });
      try {
        const rpc = strict.client({ cookie: owner.cookie, origin });
        for (const webhookUrl of [
          'http://127.0.0.1:8080/events',
          'http://localhost/events',
          'http://[::1]/events',
          'http://10.0.0.8/events',
          'http://169.254.169.254/latest',
        ])
          await expect(rpc.bots.update({ botId: local.id, webhookUrl })).rejects.toMatchObject({
            code: 'BAD_REQUEST',
            message: expect.stringContaining('BOT_EVENT_URLS=any'),
          });
        const outside = 'https://93.184.215.14/events';
        expect(await rpc.bots.update({ botId: local.id, webhookUrl: outside })).toMatchObject({
          webhookUrl: outside,
        });
      } finally {
        await strict.lifecycle.shutdown();
      }
      const inside = 'http://127.0.0.1:8080/events';
      expect(await owner.rpc.bots.update({ botId: local.id, webhookUrl: inside })).toMatchObject({
        webhookUrl: inside,
      });
    });
  });

  describe('posting events', () => {
    const checked: LookupFunction = (_hostname, options, callback) => {
      if (options.all) callback(null, [{ address: '127.0.0.1', family: 4 }]);
      else callback(null, '127.0.0.1', 4);
    };
    const pinned = postTo('public', async () => checked);
    const posted = (signal = AbortSignal.timeout(5000)) => ({
      method: 'POST' as const,
      headers: { 'content-type': 'application/json' },
      body: '{"op":"event"}',
      signal,
    });

    it('connects only to the addresses it checked', async () => {
      const seen: { host: string | undefined; body: string }[] = [];
      const server = createServer((request, response) => {
        let body = '';
        request.on('data', (chunk: Buffer) => (body += chunk.toString()));
        request.on('end', () => {
          seen.push({ host: request.headers.host, body });
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(JSON.stringify({ defer: true }));
        });
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address() as AddressInfo;
      const init = posted();
      try {
        const response = await pinned(`http://events.example:${port}/hook`, init);
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ defer: true });
        expect(seen).toEqual([{ host: `events.example:${port}`, body: '{"op":"event"}' }]);

        for (const host of ['127.0.0.1', 'localhost'])
          await expect(postTo('public')(`http://${host}:${port}/hook`, init)).rejects.toThrow(
            'public addresses',
          );
        expect(seen).toHaveLength(1);
        expect((await postTo('any')(`http://127.0.0.1:${port}/hook`, init)).status).toBe(200);
        expect(seen).toHaveLength(2);
      } finally {
        server.close();
      }
    });

    it('turns down answers without a usable status', async () => {
      let status = 0;
      const server = createSocketServer((socket) => {
        socket.on('error', () => {});
        socket.once('data', () =>
          socket.end(`HTTP/1.1 ${status} Odd\r\ncontent-length: 2\r\n\r\nok`),
        );
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address() as AddressInfo;
      try {
        for (status of [999, 600, 101, 199])
          await expect(pinned(`http://events.example:${port}/hook`, posted())).rejects.toThrow();
        status = 202;
        expect((await pinned(`http://events.example:${port}/hook`, posted())).status).toBe(202);
      } finally {
        server.close();
      }
    });

    it('gives up on a host that never resolves', async () => {
      const stuck = postTo('public', () => new Promise(() => {}));
      await expect(
        stuck('https://events.example/hook', posted(AbortSignal.timeout(20))),
      ).rejects.toMatchObject({ name: 'TimeoutError' });
    });
  });

  describe('runs', () => {
    it('keeps the steps of a finished run as they were', async () => {
      const worker = await createBot('Stepper');
      const channel = await room('steps', worker.id);
      const run = await worker.rpc.runs.start({ channelId: channel.id });
      const step = await worker.rpc.runs.addStep({ runId: run.id, label: 'Read the docs' });
      await worker.rpc.runs.update({ runId: run.id, status: 'completed' });
      await expect(
        worker.rpc.runs.updateStep({ runId: run.id, stepId: step.id, status: 'running' }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
    });

    it('ends runs that ignore a cancel, and stops their streams', async () => {
      const worker = await createBot('Stubborn');
      const channel = await room('stubborn', worker.id);
      const run = await worker.rpc.runs.start({ channelId: channel.id });
      const streamed = await worker.rpc.messages.send({
        channelId: channel.id,
        body: 'Working on it',
        streaming: true,
        runId: run.id,
      });
      await owner.rpc.runs.cancel({ runId: run.id });
      await t.bots.sweep();
      expect(await owner.rpc.runs.get({ runId: run.id })).toMatchObject({ status: 'working' });
      await t.db
        .update(runs)
        .set({ cancelRequestedAt: new Date(Date.now() - 2 * 60_000) })
        .where(eq(runs.id, run.id));
      await t.bots.sweep();
      expect(await owner.rpc.runs.get({ runId: run.id })).toMatchObject({ status: 'cancelled' });
      const [message] = await t.db
        .select({ streaming: messages.streaming, interrupted: messages.interrupted })
        .from(messages)
        .where(eq(messages.id, streamed.id));
      expect(message).toEqual({ streaming: false, interrupted: true });
    });

    it('wakes a waiting run when nobody answers in time', async () => {
      const url = 'https://bots.example.com/waiter';
      const waiter = await createBot('Waiter', url);
      const channel = await room('waiting', waiter.id);
      const run = await waiter.rpc.runs.start({ channelId: channel.id });
      await waiter.rpc.runs.update({
        runId: run.id,
        status: 'waiting',
        waitingUntil: new Date(Date.now() + 60_000),
      });
      await t.db
        .update(runs)
        .set({ waitingUntil: new Date(Date.now() - 1000) })
        .where(eq(runs.id, run.id));
      await t.bots.sweep();
      await t.bots.idle();
      expect(await owner.rpc.runs.get({ runId: run.id })).toMatchObject({ status: 'working' });
      expect(deliveredTo(url, 'run.wait_expired')).toMatchObject([
        { data: { run: { id: run.id } } },
      ]);
    });
  });

  it('lets bots say what they are working on', async () => {
    const worker = await createBot('Worker');
    const channel = await room('work', alice.id, worker.id);
    const stream = await alice.rpc.events.subscribe({ workspaceId });
    await worker.rpc.channels.typing({ channelId: channel.id, status: 'Searching docs…' });
    for (;;) {
      const { value } = await stream.next();
      if ((value as Signal).type !== 'typing') continue;
      expect(value).toMatchObject({
        data: { userId: worker.id, status: 'Searching docs…' },
      });
      break;
    }
    await stream.return(undefined);
  });
});
