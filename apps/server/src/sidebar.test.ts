import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness, type Harness, type Member } from './testing/harness.ts';

describe('sidebar', () => {
  let t: Harness;
  let owner: Awaited<ReturnType<typeof t.signUp>> & { id: string };
  let alice: Member;
  let bob: Member;
  let workspaceId: string;

  const join = () => t.join(owner, workspaceId);

  const names = async (person: typeof owner) =>
    (await person.rpc.categories.list({ workspaceId })).map(({ name }) => name);

  const order = async (person: typeof owner, categoryId: string | null) =>
    (await person.rpc.channels.list({ workspaceId }))
      .filter((channel) => channel.categoryId === categoryId && channel.kind !== 'direct')
      .toSorted((a, b) => ((a.position ?? '') < (b.position ?? '') ? -1 : 1))
      .map(({ name }) => name);

  beforeAll(async () => {
    t = await createHarness();
    const signedUp = await t.signUp('owner@example.com');
    owner = { ...signedUp, id: (await signedUp.rpc.users.me()).id };
    workspaceId = (await owner.rpc.workspaces.create({ name: 'Acme', slug: 'acme' })).id;
    [alice, bob] = [await join(), await join()];
  });

  describe('categories', () => {
    it('lets only admins arrange categories', async () => {
      const engineering = await owner.rpc.categories.create({ workspaceId, name: 'Engineering' });
      const design = await owner.rpc.categories.create({ workspaceId, name: 'Design' });
      await expect(alice.rpc.categories.create({ workspaceId, name: 'Mine' })).rejects.toThrow(
        'Only owners and admins',
      );
      await expect(
        alice.rpc.categories.update({ categoryId: design.id, name: 'Art' }),
      ).rejects.toThrow('Only owners and admins');

      await owner.rpc.categories.move({ categoryId: design.id, afterId: null });
      expect(await names(owner)).toEqual(['Design', 'Engineering']);
      await owner.rpc.categories.move({ categoryId: design.id, afterId: engineering.id });
      expect(await names(owner)).toEqual(['Engineering', 'Design']);
    });

    it('shows members only categories holding a channel they can see', async () => {
      const [engineering] = await owner.rpc.categories.list({ workspaceId });
      const secret = await owner.rpc.categories.create({ workspaceId, name: 'Secret' });
      await owner.rpc.channels.create({
        workspaceId,
        name: 'deploys',
        categoryId: engineering!.id,
      });
      await owner.rpc.channels.create({
        workspaceId,
        name: 'board',
        kind: 'private',
        categoryId: secret.id,
      });

      expect(await names(alice)).toEqual(['Engineering']);
      expect(await names(owner)).toEqual(['Engineering', 'Design', 'Secret']);
    });

    it('moves channels between categories without changing who can see them', async () => {
      const [engineering, design] = await owner.rpc.categories.list({ workspaceId });
      const api = await alice.rpc.channels.create({ workspaceId, name: 'api' });
      const web = await alice.rpc.channels.create({
        workspaceId,
        name: 'web',
        categoryId: engineering!.id,
      });

      await alice.rpc.channels.move({
        channelId: api.id,
        categoryId: engineering!.id,
        afterId: null,
      });
      expect(await order(alice, engineering!.id)).toEqual(['api', 'deploys', 'web']);
      await alice.rpc.channels.move({
        channelId: api.id,
        categoryId: engineering!.id,
        afterId: web.id,
      });
      expect(await order(alice, engineering!.id)).toEqual(['deploys', 'web', 'api']);

      await expect(
        bob.rpc.channels.move({ channelId: api.id, categoryId: design!.id }),
      ).rejects.toThrow('Only the creator or workspace admins');
      const moved = await owner.rpc.channels.move({ channelId: api.id, categoryId: design!.id });
      expect(moved).toMatchObject({ categoryId: design!.id, kind: 'public' });
    });

    it('returns channels to the uncategorized list when a category is deleted', async () => {
      const [, design] = await owner.rpc.categories.list({ workspaceId });
      await owner.rpc.categories.delete({ categoryId: design!.id });
      const api = (await owner.rpc.channels.list({ workspaceId })).find(
        ({ name }) => name === 'api',
      );
      expect(api).toMatchObject({ categoryId: null });
    });
  });

  describe('favorites', () => {
    it('keeps channels, pages and issues in your own order', async () => {
      const channel = await alice.rpc.channels.create({ workspaceId, name: 'starred' });
      const document = await alice.rpc.documents.create({ workspaceId, parentId: null });
      const team = await owner.rpc.teams.create({ workspaceId, name: 'Engineering', key: 'ENG' });
      const issue = await alice.rpc.issues.create({ teamId: team.id, title: 'Ship it' });

      const first = await alice.rpc.favorites.add({ channelId: channel.id });
      const again = await alice.rpc.favorites.add({ channelId: channel.id });
      expect(again.id).toBe(first.id);
      await alice.rpc.favorites.add({ documentId: document.id });
      const third = await alice.rpc.favorites.add({ issueId: issue.id });
      expect(third.issue).toMatchObject({ identifier: 'ENG-1', title: 'Ship it' });

      await alice.rpc.favorites.move({ favoriteId: third.id, afterId: null });
      const listed = await alice.rpc.favorites.list({ workspaceId });
      expect(
        listed.map((favorite) => favorite.issue?.id ?? favorite.channelId ?? favorite.documentId),
      ).toEqual([issue.id, channel.id, document.id]);
      expect(await bob.rpc.favorites.list({ workspaceId })).toEqual([]);

      await alice.rpc.favorites.remove({ favoriteId: first.id });
      expect(await alice.rpc.favorites.list({ workspaceId })).toHaveLength(2);
      await expect(bob.rpc.favorites.remove({ favoriteId: third.id })).rejects.toThrow();
    });

    it('refuses an archived channel', async () => {
      const old = await alice.rpc.channels.create({ workspaceId, name: 'shelved' });
      await alice.rpc.channels.archive({ channelId: old.id });
      await expect(alice.rpc.favorites.add({ channelId: old.id })).rejects.toMatchObject({
        code: 'CONFLICT',
      });
    });

    it('drops a private channel you left', async () => {
      const secret = await alice.rpc.channels.create({
        workspaceId,
        name: 'hush',
        kind: 'private',
      });
      await alice.rpc.favorites.add({ channelId: secret.id });
      await alice.rpc.channels.leave({ channelId: secret.id });
      const listed = await alice.rpc.favorites.list({ workspaceId });
      expect(listed.some(({ channelId }) => channelId === secret.id)).toBe(false);
    });
  });

  describe('direct conversations', () => {
    it('hides one until a new message arrives', async () => {
      const direct = await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      await alice.rpc.messages.send({ channelId: direct.id, body: 'hi' });
      expect(
        await alice.rpc.channels.setHidden({ channelId: direct.id, hidden: true }),
      ).toMatchObject({ hidden: true });
      await bob.rpc.messages.send({ channelId: direct.id, body: 'hello' });
      const shown = await alice.rpc.channels.get({ channelId: direct.id });
      expect(shown).toMatchObject({ hidden: false });
      expect(shown.lastMessageId).not.toBeNull();

      await alice.rpc.channels.setHidden({ channelId: direct.id, hidden: true });
      await alice.rpc.channels.openDirect({ workspaceId, userIds: [bob.id] });
      expect(await alice.rpc.channels.get({ channelId: direct.id })).toMatchObject({
        hidden: false,
      });
    });
  });
});
