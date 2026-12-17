import { sessions, users } from '@opencompany/db/schema';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness, json, origin, type Harness } from './testing/harness.ts';

describe('app', () => {
  let t: Harness;
  let mino: Awaited<ReturnType<typeof t.signUp>>;

  beforeAll(async () => {
    t = await createHarness();
    mino = await t.signUp('Mino@Example.com');
  });

  it('reports health', async () => {
    expect(await (await t.fetch('/health')).json()).toEqual({ status: 'ok' });
    expect(await (await t.fetch('/health/ready')).json()).toEqual({ status: 'ready' });
  });

  describe('auth', () => {
    it('signs up with a normalized email and an http-only session cookie', async () => {
      expect(mino.response.status).toBe(201);
      expect(await mino.response.json()).toMatchObject({ name: 'Mino', email: 'mino@example.com' });
      expect(mino.response.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax/);
    });

    it('rejects duplicate emails and weak passwords', async () => {
      expect((await t.signUp('mino@example.com')).response.status).toBe(409);
      const weak = await t.fetch(
        '/auth/sign-up',
        json({ name: 'x', email: 'x@example.com', password: 'short' }),
      );
      expect(weak.status).toBe(400);
    });

    it('signs in only with the right password', async () => {
      const wrong = await t.fetch(
        '/auth/sign-in',
        json({ email: 'mino@example.com', password: 'nope-nope-nope' }),
      );
      expect(wrong.status).toBe(401);
      const right = await t.fetch(
        '/auth/sign-in',
        json({ email: 'MINO@example.com', password: 'correct-horse-battery' }),
      );
      expect(right.status).toBe(200);
    });

    it('ends the session on sign-out', async () => {
      const { cookie, rpc } = await t.signUp('leaver@example.com');
      await t.fetch('/auth/sign-out', { method: 'POST', headers: { cookie, origin } });
      await expect(rpc.users.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    });

    it('sends a renewed session cookie when it extends the session', async () => {
      const { cookie, rpc } = await t.signUp('renewal@example.com');
      const { id } = await rpc.users.me();
      await t.db
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) })
        .where(eq(sessions.userId, id));

      const response = await t.fetch('/api/users/me', { headers: { cookie } });
      expect(response.status).toBe(200);
      expect(response.headers.get('set-cookie') ?? '').toMatch(/^oc_session=/);
    });

    it('limits the size of what it accepts', async () => {
      const response = await t.fetch(
        '/auth/sign-in',
        json({ email: 'mino@example.com', password: 'x'.repeat(2 * 1024 * 1024) }),
      );
      expect(response.status).toBe(413);

      const tooLong = await t.fetch('/api/channels/00000000-0000-4000-8000-000000000000/messages', {
        method: 'POST',
        headers: { cookie: mino.cookie, origin, 'content-type': 'application/json' },
        body: JSON.stringify({ body: 'x'.repeat(5 * 1024 * 1024) }),
      });
      expect(tooLong.status).toBe(413);
    });

    it('rejects cookie-authenticated writes from other origins', async () => {
      const create = (headers: Record<string, string>) =>
        t.fetch('/api/api-keys', {
          ...json({ name: 'stolen' }),
          headers: { ...headers, 'content-type': 'text/plain' },
        });

      expect((await create({ cookie: mino.cookie, origin: 'https://evil.example' })).status).toBe(
        403,
      );
      expect((await create({ cookie: mino.cookie })).status).toBe(403);
    });
  });

  describe('api keys', () => {
    it('authenticates REST calls and tracks usage', async () => {
      const { token, preview } = await mino.rpc.apiKeys.create({ name: 'cli' });
      expect(token).toMatch(/^oc_/);
      expect(token.startsWith(preview.slice(0, -1))).toBe(true);

      expect((await t.fetch('/api/users/me')).status).toBe(401);
      const me = await t.fetch('/api/users/me', { headers: { authorization: `Bearer ${token}` } });
      expect(await me.json()).toMatchObject({ email: 'mino@example.com' });

      const [listed] = await mino.rpc.apiKeys.list();
      expect(listed).toMatchObject({ name: 'cli', lastUsedAt: expect.any(Date) });
      expect(listed).not.toHaveProperty('token');
    });

    it('stops working once revoked', async () => {
      const { id, token } = await mino.rpc.apiKeys.create({ name: 'temporary' });
      await mino.rpc.apiKeys.revoke({ id });
      await expect(t.client({ authorization: `Bearer ${token}` }).users.me()).rejects.toMatchObject(
        {
          code: 'UNAUTHORIZED',
        },
      );
    });
  });

  describe('workspaces', () => {
    it('makes the creator the owner', async () => {
      const workspace = await mino.rpc.workspaces.create({ name: 'minocorp', slug: 'minocorp' });
      expect(workspace).toMatchObject({ slug: 'minocorp', role: 'owner' });
      expect(await mino.rpc.workspaces.list()).toEqual([workspace]);
      expect(await mino.rpc.members.list({ workspaceId: workspace.id })).toEqual([
        expect.objectContaining({ email: 'mino@example.com', role: 'owner' }),
      ]);
    });

    it('rejects taken slugs', async () => {
      await expect(
        mino.rpc.workspaces.create({ name: 'again', slug: 'minocorp' }),
      ).rejects.toMatchObject({
        code: 'CONFLICT',
      });
    });

    it('rejects slugs the web app uses as routes', async () => {
      await expect(
        mino.rpc.workspaces.create({ name: 'Sign in', slug: 'sign-in' }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('hides workspaces from non-members', async () => {
      const [workspace] = await mino.rpc.workspaces.list();
      const stranger = await t.signUp('stranger@example.com');
      await expect(stranger.rpc.members.list({ workspaceId: workspace!.id })).rejects.toMatchObject(
        {
          code: 'NOT_FOUND',
        },
      );
    });
  });

  describe('bots', () => {
    const asBot = (token: string) => t.client({ authorization: `Bearer ${token}` });

    async function createBot(name: string) {
      const [workspace] = await mino.rpc.workspaces.list();
      const bot = await mino.rpc.bots.create({
        workspaceId: workspace!.id,
        name,
        description: 'Triages issues',
      });
      const { token } = await mino.rpc.bots.keys.create({ botId: bot.id, name: 'default' });
      return { workspace: workspace!, bot, token };
    }

    it('joins the workspace as a member', async () => {
      const { workspace, bot } = await createBot('Triage');
      expect(bot).toMatchObject({ name: 'Triage', description: 'Triages issues' });
      expect(await mino.rpc.bots.list({ workspaceId: workspace.id })).toEqual([
        { ...bot, blocked: false, home: null },
      ]);
      expect(await mino.rpc.members.list({ workspaceId: workspace.id })).toContainEqual(
        expect.objectContaining({ userId: bot.id, kind: 'bot', email: null, role: 'member' }),
      );
    });

    it('acts as itself with its own key', async () => {
      const { bot, token } = await createBot('Scribe');
      expect(await asBot(token).users.me()).toEqual({
        id: bot.id,
        kind: 'bot',
        name: 'Scribe',
        email: null,
        avatarId: null,
        status: null,
        timeZone: null,
        timeZoneAutomatic: true,
      });
      expect(await asBot(token).workspaces.list()).toEqual([
        expect.objectContaining({ role: 'member' }),
      ]);
    });

    it('cannot mint keys, create workspaces or manage bots', async () => {
      const { workspace, bot, token } = await createBot('Contained');
      const forbidden = { code: 'FORBIDDEN' };
      await expect(asBot(token).apiKeys.create({ name: 'escape' })).rejects.toMatchObject(
        forbidden,
      );
      await expect(
        asBot(token).workspaces.create({ name: 'own', slug: 'own' }),
      ).rejects.toMatchObject(forbidden);
      await expect(
        asBot(token).bots.keys.create({ botId: bot.id, name: 'more' }),
      ).rejects.toMatchObject(forbidden);
      await expect(
        asBot(token).bots.create({ workspaceId: workspace.id, name: 'child' }),
      ).rejects.toMatchObject(forbidden);
    });

    it('is invisible to outsiders', async () => {
      const { workspace, bot } = await createBot('Private');
      const outsider = await t.signUp('outsider@example.com');
      const notFound = { code: 'NOT_FOUND' };
      await expect(outsider.rpc.bots.list({ workspaceId: workspace.id })).rejects.toMatchObject(
        notFound,
      );
      await expect(outsider.rpc.bots.delete({ botId: bot.id })).rejects.toMatchObject(notFound);
    });

    it('stops working once its key is revoked or it is deleted', async () => {
      const { workspace, bot, token } = await createBot('Temporary');
      const [key] = await mino.rpc.bots.keys.list({ botId: bot.id });
      await mino.rpc.bots.keys.revoke({ botId: bot.id, keyId: key!.id });
      await expect(asBot(token).users.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

      const { token: second } = await mino.rpc.bots.keys.create({ botId: bot.id, name: 'second' });
      await mino.rpc.bots.delete({ botId: bot.id });
      await expect(asBot(second).users.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
      expect(await mino.rpc.bots.list({ workspaceId: workspace.id })).not.toContainEqual(
        expect.objectContaining({ id: bot.id }),
      );
    });

    it('keeps humans and bots apart in the database', async () => {
      await expect(t.db.insert(users).values({ kind: 'human', name: 'ghost' })).rejects.toThrow();
      await expect(
        t.db.insert(users).values({ kind: 'bot', name: 'imposter', email: 'x@example.com' }),
      ).rejects.toThrow();
    });
  });

  it('describes the whole API, dates included', async () => {
    const response = await t.fetch('/api/spec.json');
    expect(response.status).toBe(200);
    const { paths } = (await response.json()) as {
      paths: Record<string, Record<string, Record<string, unknown>>>;
    };
    const operations = Object.values(paths).flatMap((item) => Object.values(item));
    expect(operations.length).toBeGreaterThan(150);
    expect(operations.find(({ operationId }) => operationId === 'messages.send')).toMatchObject({
      tags: ['messages'],
    });
    expect(paths['/runs/{runId}']!.patch).toMatchObject({
      requestBody: {
        content: {
          'application/json': {
            schema: { properties: { waitingUntil: { type: 'string', format: 'date-time' } } },
          },
        },
      },
    });
  });

  describe('mcp', () => {
    it('challenges anonymous requests at the HTTP layer', async () => {
      const response = await t.fetch('/mcp', { method: 'POST' });
      expect(response.status).toBe(401);
      expect(response.headers.get('www-authenticate')).toMatch(/^Bearer /);
    });

    it('exposes the API as tools', async () => {
      const { token } = await mino.rpc.apiKeys.create({ name: 'agent' });
      const mcp = await t.connectMcp(token);

      const { tools } = await mcp.listTools();
      expect(tools.map((tool) => tool.name)).toEqual(
        expect.arrayContaining([
          'users_me',
          'workspaces_create',
          'workspaces_list',
          'members_list',
          'members_updateRole',
          'bots_create',
          'bots_keys_create',
          'events_list',
        ]),
      );

      expect(tools.map((tool) => tool.name)).not.toContain('events_subscribe');
      expect(tools.find(({ name }) => name === 'runs_update')?.inputSchema).toMatchObject({
        required: ['runId'],
        properties: { waitingUntil: { type: 'string', format: 'date-time' } },
      });

      const result = await mcp.callTool({ name: 'workspaces_list', arguments: {} });
      expect(result.structuredContent).toMatchObject({
        result: [{ slug: 'minocorp', role: 'owner' }],
      });
      await mcp.close();
    });
  });

  it('fails readiness while draining', async () => {
    await t.lifecycle.shutdown();
    expect((await t.fetch('/health/ready')).status).toBe(503);
  });
});
