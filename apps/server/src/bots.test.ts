import { createHmac } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { auditLogs, botDeliveries } from '@opencompany/db/schema';
import type { Signal } from './live/live.ts';
import { createHarness } from './testing/harness.ts';

describe('bots and webhooks', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof join>>;
  let alice: Awaited<ReturnType<typeof join>>;
  let workspaceId: string;
  let accounts = 0;

  async function join() {
    const person = await t.signUp(`person${++accounts}@example.com`);
    if (workspaceId) {
      const { token } = await owner.rpc.invitations.create({ workspaceId });
      await person.rpc.invitations.accept({ token });
    }
    return { ...person, id: (await person.rpc.users.me()).id };
  }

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
    owner = await join();
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    alice = await join();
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
