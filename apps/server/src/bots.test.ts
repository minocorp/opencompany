import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { botDeliveries } from '@opencompany/db/schema';
import type { Signal } from './live/live.ts';
import { signature } from './notifications/bot-events.ts';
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

  async function createBot(name: string, eventUrl: string | null = null) {
    const bot = await owner.rpc.bots.create({ workspaceId, name });
    const { token } = await owner.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
    const details = await owner.rpc.bots.update({ botId: bot.id, eventUrl });
    return { ...details, rpc: t.client({ authorization: `Bearer ${token}` }) };
  }

  async function room(name: string, ...memberIds: string[]) {
    const channel = await owner.rpc.channels.create({ workspaceId, name });
    for (const userId of memberIds)
      await owner.rpc.channels.addMember({ channelId: channel.id, userId });
    return channel;
  }

  const deliveredTo = (url: string) =>
    t.received
      .filter((request) => request.url === url)
      .map((request) => JSON.parse(request.body) as Record<string, unknown>);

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

  describe('events', () => {
    it('sends signed mentions and direct messages to the event url', async () => {
      const url = 'https://bots.example.com/scribe';
      const scribe = await createBot('Scribe', url);
      expect(scribe.eventSecret).toMatch(/^ocs_/);
      const channel = await room('docs', alice.id, scribe.id);

      await alice.rpc.messages.send({ channelId: channel.id, body: 'no mention' });
      const mention = await alice.rpc.messages.send({
        channelId: channel.id,
        body: `<@${scribe.id}> summarize`,
      });
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [scribe.id] });
      await alice.rpc.messages.send({ channelId: direct.id, body: 'hello' });
      await t.botEvents.idle();

      expect(deliveredTo(url)).toMatchObject([
        { type: 'message', reason: 'mention', message: { id: mention.id } },
        { type: 'message', reason: 'direct', message: { body: 'hello' } },
      ]);
      const [request] = t.received.filter((request) => request.url === url);
      const [, timestamp, signed] = /^t=(\d+),v1=(\w+)$/.exec(
        request!.headers.get('opencompany-signature')!,
      )!;
      expect(signed).toBe(signature(scribe.eventSecret!, Number(timestamp), request!.body));
    });

    it('sends assigned issues', async () => {
      const url = 'https://bots.example.com/triage';
      const triage = await createBot('Triage', url);
      const team = await owner.rpc.teams.create({ workspaceId, name: 'Engineering', key: 'ENG' });
      const issue = await owner.rpc.issues.create({
        teamId: team.id,
        title: 'Fix login',
        assigneeId: triage.id,
      });
      await t.botEvents.idle();
      expect(deliveredTo(url)).toMatchObject([
        { type: 'issue.assigned', actorId: owner.id, issue: { id: issue.id } },
      ]);
    });

    it('retries failed deliveries later', async () => {
      const url = 'https://bots.example.com/fail';
      const flaky = await createBot('Flaky', url);
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [flaky.id] });
      await alice.rpc.messages.send({ channelId: direct.id, body: 'ping' });
      await t.botEvents.idle();
      expect(deliveredTo(url)).toHaveLength(1);
      expect(
        await t.db
          .select({ attempts: botDeliveries.attempts })
          .from(botDeliveries)
          .where(eq(botDeliveries.botId, flaky.id)),
      ).toEqual([{ attempts: 1 }]);
    });
  });

  describe('commands', () => {
    it('lets bots register commands that channel members can run', async () => {
      const url = 'https://bots.example.com/deploy';
      const deployer = await createBot('Deployer', url);
      await deployer.rpc.bots.setCommands({
        commands: [
          {
            name: 'deploy',
            description: 'Deploy a service',
            options: [
              {
                name: 'service',
                type: 'string',
                required: true,
                choices: [
                  { name: 'Web', value: 'web' },
                  { name: 'API', value: 'api' },
                ],
              },
              { name: 'notify', type: 'user' },
            ],
          },
        ],
      });
      const channel = await room('release', alice.id);
      expect(await alice.rpc.commands.list({ channelId: channel.id })).toEqual([]);
      await owner.rpc.channels.addMember({ channelId: channel.id, userId: deployer.id });
      expect(await alice.rpc.commands.list({ channelId: channel.id })).toMatchObject([
        { botId: deployer.id, botName: 'Deployer', name: 'deploy' },
      ]);

      const run = (args: Record<string, string | number | boolean>) =>
        alice.rpc.commands.invoke({
          channelId: channel.id,
          botId: deployer.id,
          name: 'deploy',
          arguments: args,
        });
      await expect(run({})).rejects.toThrow('service is required');
      await expect(run({ service: 'db' })).rejects.toThrow('one of its choices');
      await expect(run({ service: 'web', notify: 'nobody' })).rejects.toThrow('must be a user');

      const { invocationId, reachable } = await run({ service: 'web', notify: owner.id });
      expect(reachable).toBe(true);
      await t.botEvents.idle();
      expect(deliveredTo(url)).toMatchObject([
        {
          type: 'command',
          invocation: {
            id: invocationId,
            userId: alice.id,
            channelId: channel.id,
            name: 'deploy',
            arguments: { service: 'web', notify: owner.id },
          },
        },
      ]);

      const reply = await deployer.rpc.messages.send({
        channelId: channel.id,
        body: 'Deploying web',
        invocationId,
      });
      expect(reply.invocation).toEqual({ id: invocationId, userId: alice.id, name: 'deploy' });
      await expect(
        alice.rpc.messages.send({ channelId: channel.id, body: 'fake', invocationId }),
      ).rejects.toThrow('Reply to a command sent to you');
    });

    it('says when a bot cannot be reached', async () => {
      const silent = await createBot('Silent');
      await silent.rpc.bots.setCommands({ commands: [{ name: 'ping' }] });
      const channel = await room('quiet', silent.id);
      await expect(
        owner.rpc.commands.invoke({ channelId: channel.id, botId: silent.id, name: 'ping' }),
      ).resolves.toMatchObject({ reachable: false });
      await expect(owner.rpc.bots.setCommands({ commands: [{ name: 'ping' }] })).rejects.toThrow(
        'Only bots register commands',
      );
    });

    it('shows private replies only to their recipient until dismissed', async () => {
      const helper = await createBot('Helper');
      await helper.rpc.bots.setCommands({ commands: [{ name: 'help' }] });
      const channel = await room('support', alice.id, helper.id);
      const { invocationId } = await alice.rpc.commands.invoke({
        channelId: channel.id,
        botId: helper.id,
        name: 'help',
      });

      const ephemeral = await helper.rpc.ephemerals.send({
        channelId: channel.id,
        recipientId: alice.id,
        body: 'Try /deploy',
        invocationId,
      });
      expect(await alice.rpc.ephemerals.list({ channelId: channel.id })).toMatchObject([
        { id: ephemeral.id, body: 'Try /deploy', invocation: { name: 'help' } },
      ]);
      expect(await owner.rpc.ephemerals.list({ channelId: channel.id })).toEqual([]);
      await expect(owner.rpc.ephemerals.dismiss({ ephemeralId: ephemeral.id })).rejects.toThrow();
      await alice.rpc.ephemerals.dismiss({ ephemeralId: ephemeral.id });
      expect(await alice.rpc.ephemerals.list({ channelId: channel.id })).toEqual([]);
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
