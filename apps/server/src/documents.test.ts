import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import * as Y from 'yjs';
import { contentOf, fromMarkdown, replaceContent, toMarkdown } from '@opencompany/editor';
import { documentUpdates } from '@opencompany/db/schema';
import { createHarness } from './testing/harness.ts';

describe('documents', () => {
  let t: Awaited<ReturnType<typeof createHarness>>;
  let owner: Awaited<ReturnType<typeof join>>;
  let alice: Awaited<ReturnType<typeof join>>;
  let bob: Awaited<ReturnType<typeof join>>;
  let workspaceId: string;
  let accounts = 0;

  async function join() {
    const person = await t.signUp(`docs${++accounts}@example.com`);
    const { token } = await owner.rpc.invitations.create({ workspaceId });
    await person.rpc.invitations.accept({ token });
    const { id, name } = await person.rpc.users.me();
    return { ...person, id, name };
  }

  beforeAll(async () => {
    t = await createHarness();
    const founder = await t.signUp('docs-owner@example.com');
    workspaceId = (await founder.rpc.workspaces.create({ name: 'Docs Co', slug: 'docs-co' })).id;
    owner = { ...founder, ...(await founder.rpc.users.me()) };
    [alice, bob] = [await join(), await join()];
  });

  describe('pages', () => {
    it('creates pages from Markdown and reads them back with mentions resolved', async () => {
      const page = await alice.rpc.documents.create({
        workspaceId,
        title: 'Handbook',
        icon: '📘',
        markdown: `# Welcome\n\nAsk <@${bob.id}> about **anything** in DOCS-1.\n\n- [ ] read this`,
      });
      const read = await bob.rpc.documents.get({ documentId: page.id });
      expect(read).toMatchObject({ title: 'Handbook', icon: '📘', creatorId: alice.id });
      expect(read.markdown).toBe(
        `# Welcome\n\nAsk <@${bob.id}> about **anything** in DOCS-1.\n\n- [ ] read this`,
      );
      const [hit] = await bob.rpc.documents.search({ workspaceId, query: 'anything' });
      expect(hit).toMatchObject({ id: page.id, snippet: expect.stringContaining(`@${bob.name}`) });
    });

    it('orders siblings and moves pages without cycles', async () => {
      const parent = await alice.rpc.documents.create({ workspaceId, title: 'Projects' });
      const [first, second, third] = [
        await alice.rpc.documents.create({ workspaceId, parentId: parent.id, title: 'One' }),
        await alice.rpc.documents.create({ workspaceId, parentId: parent.id, title: 'Two' }),
        await alice.rpc.documents.create({ workspaceId, parentId: parent.id, title: 'Three' }),
      ];
      await bob.rpc.documents.update({ documentId: third!.id, afterId: null });
      await bob.rpc.documents.update({ documentId: first!.id, afterId: second!.id });
      const children = (await bob.rpc.documents.list({ workspaceId })).filter(
        (page) => page.parentId === parent.id,
      );
      expect(children.map(({ title }) => title)).toEqual(['Three', 'Two', 'One']);

      await expect(
        bob.rpc.documents.update({ documentId: parent.id, parentId: first!.id }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      const moved = await bob.rpc.documents.update({ documentId: first!.id, parentId: null });
      expect(moved).toMatchObject({ parentId: null, editorId: bob.id });
    });

    it('keeps pages to workspace members', async () => {
      const page = await alice.rpc.documents.create({ workspaceId, title: 'Private to us' });
      const outsider = await t.signUp('docs-outsider@example.com');
      await expect(outsider.rpc.documents.get({ documentId: page.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      await expect(outsider.rpc.documents.list({ workspaceId })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });

    it('lets only the creator or admins delete a page and its subpages', async () => {
      const root = await alice.rpc.documents.create({ workspaceId, title: 'Old' });
      const child = await alice.rpc.documents.create({
        workspaceId,
        parentId: root.id,
        title: 'Older',
      });
      await expect(bob.rpc.documents.delete({ documentId: root.id })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await owner.rpc.documents.delete({ documentId: root.id });
      await expect(alice.rpc.documents.get({ documentId: child.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      const channel = await alice.rpc.channels.get({ channelId: child.channelId });
      expect(channel.archivedAt).toBeInstanceOf(Date);
    });
  });

  describe('content', () => {
    it('replaces and appends Markdown and keeps versions to restore', async () => {
      const page = await alice.rpc.documents.create({
        workspaceId,
        title: 'Spec',
        markdown: 'First draft',
      });
      const appended = await bob.rpc.documents.write({
        documentId: page.id,
        markdown: '## Details\n\nMore here',
        mode: 'append',
      });
      expect(appended.markdown).toBe('First draft\n\n## Details\n\nMore here');
      expect(appended.editorId).toBe(bob.id);

      await alice.rpc.documents.write({
        documentId: page.id,
        markdown: 'Rewritten',
        mode: 'replace',
      });
      expect((await alice.rpc.documents.get({ documentId: page.id })).markdown).toBe('Rewritten');
      const [latest, earlier] = await alice.rpc.documents.versions({ documentId: page.id });
      expect(latest!.editorIds).toEqual([alice.id]);
      expect(earlier!.editorIds).toEqual([bob.id]);
      expect(
        (await alice.rpc.documents.version({ documentId: page.id, versionId: earlier!.id }))
          .markdown,
      ).toBe('First draft\n\n## Details\n\nMore here');
      await alice.rpc.documents.restore({ documentId: page.id, versionId: earlier!.id });
      expect((await alice.rpc.documents.get({ documentId: page.id })).markdown).toBe(
        'First draft\n\n## Details\n\nMore here',
      );
      expect(
        await t.db
          .select({ id: documentUpdates.id })
          .from(documentUpdates)
          .where(eq(documentUpdates.documentId, page.id)),
      ).toEqual([]);
    });

    it('syncs live edits between server instances through Postgres', async () => {
      const page = await alice.rpc.documents.create({ workspaceId, title: 'Live' });
      const other = await t.startInstance();
      const watcher = await other.collaboration.hocuspocus.openDirectConnection(page.id, {
        userId: bob.id,
      });
      try {
        await t.collaboration.edit(page.id, alice.id, (document) =>
          replaceContent(document, fromMarkdown('Typed on the first instance')),
        );
        await vi.waitFor(() =>
          expect(toMarkdown(contentOf(watcher.document!))).toBe('Typed on the first instance'),
        );

        await watcher.transact((document) =>
          replaceContent(document, fromMarkdown('Answered from the second')),
        );
        await other.collaboration.settle(page.id);
        await vi.waitFor(async () =>
          expect((await alice.rpc.documents.get({ documentId: page.id })).markdown).toBe(
            'Answered from the second',
          ),
        );
      } finally {
        await watcher.disconnect();
        await other.lifecycle.shutdown();
      }
    });

    it('merges concurrent edits instead of overwriting them', async () => {
      const page = await alice.rpc.documents.create({
        workspaceId,
        title: 'Merge',
        markdown: 'Shared line',
      });
      const other = await t.startInstance();
      const first = await t.collaboration.hocuspocus.openDirectConnection(page.id, {
        userId: alice.id,
      });
      const second = await other.collaboration.hocuspocus.openDirectConnection(page.id, {
        userId: bob.id,
      });
      try {
        const append = (text: string) => (document: Y.Doc) => {
          const paragraph = new Y.XmlElement('paragraph');
          paragraph.insert(0, [new Y.XmlText(text)]);
          document.getXmlFragment('default').push([paragraph]);
        };
        await Promise.all([
          first.transact(append('From Alice')),
          second.transact(append('From Bob')),
        ]);
        await vi.waitFor(() => {
          for (const connection of [first, second]) {
            const markdown = toMarkdown(contentOf(connection.document!));
            expect(markdown).toContain('From Alice');
            expect(markdown).toContain('From Bob');
          }
        });
      } finally {
        await first.disconnect();
        await second.disconnect();
        await other.lifecycle.shutdown();
      }
      const { markdown } = await alice.rpc.documents.get({ documentId: page.id });
      expect(markdown).toContain('Shared line');
      expect(markdown).toContain('From Alice');
      expect(markdown).toContain('From Bob');
    });
  });

  describe('images', () => {
    it('keeps page uploads for every member and spares them from cleanup', async () => {
      const page = await alice.rpc.documents.create({ workspaceId, title: 'Gallery' });
      const image = await alice.rpc.files.upload({
        workspaceId,
        documentId: page.id,
        file: new File(['png'], 'shot.png', { type: 'image/png' }),
      });
      const outsider = await t.signUp('docs-viewer@example.com');
      const status = async (cookie: string) =>
        (await t.fetch(`/files/${image.id}`, { headers: { cookie } })).status;
      expect(await status(bob.cookie)).toBe(200);
      expect(await status(outsider.cookie)).toBe(404);
      await t.janitor.sweep(new Date(Date.now() + 25 * 60 * 60 * 1000));
      expect(await status(bob.cookie)).toBe(200);
    });
  });

  describe('comments', () => {
    it('lets members comment without joining and notifies the page creator', async () => {
      const device = 'https://push.example.com/docs-alice';
      await alice.rpc.notifications.subscribe({
        endpoint: device,
        keys: { p256dh: 'k', auth: 'a' },
      });
      const page = await alice.rpc.documents.create({ workspaceId, title: 'Roadmap' });
      await bob.rpc.messages.send({ channelId: page.channelId, body: 'Looks good' });
      const channels = await bob.rpc.channels.list({ workspaceId });
      expect(channels.some(({ id }) => id === page.channelId)).toBe(false);
      await vi.waitFor(() =>
        expect(t.pushed.filter(({ endpoint }) => endpoint === device)).toHaveLength(1),
      );
      expect(t.pushed.find(({ endpoint }) => endpoint === device)?.payload).toEqual({
        title: 'Comment on Roadmap',
        body: `${bob.name}: Looks good`,
        url: `/docs-co/doc/${page.id}?comments=open`,
        tag: page.id,
      });
    });
  });

  it('announces page changes in the event log', async () => {
    const after = (await bob.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;
    const page = await alice.rpc.documents.create({ workspaceId, title: 'Logged' });
    await alice.rpc.documents.update({ documentId: page.id, title: 'Logged!' });
    await alice.rpc.documents.delete({ documentId: page.id });
    expect(await bob.rpc.events.list({ workspaceId, after })).toMatchObject([
      { type: 'document.created', data: { documentId: page.id } },
      { type: 'document.updated', data: { documentId: page.id, fields: ['title'] } },
      { type: 'document.deleted', data: { documentIds: [page.id] } },
    ]);
  });
});
