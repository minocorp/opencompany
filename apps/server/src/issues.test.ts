import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { createHarness, type Harness, type Member } from './testing/harness.ts';

describe('issues', () => {
  let t: Harness;
  let owner: Member;
  let alice: Member;
  let bob: Member;
  let workspaceId: string;
  let team: Awaited<ReturnType<typeof owner.rpc.teams.create>>;

  const join = () => t.join(owner, workspaceId);

  const statusNamed = (name: string) => team.statuses.find((status) => status.name === name)!.id;

  beforeAll(async () => {
    t = await createHarness();
    const founder = await t.signUp('issues-owner@example.com');
    workspaceId = (await founder.rpc.workspaces.create({ name: 'Acme Labs', slug: 'acme-issues' }))
      .id;
    owner = { ...founder, ...(await founder.rpc.users.me()) };
    [alice, bob] = [await join(), await join()];
    team = await owner.rpc.teams.create({ workspaceId, name: 'Engineering', key: 'eng' });
  });

  describe('teams', () => {
    it('gives a new workspace a default team with the usual statuses', async () => {
      const teams = await alice.rpc.teams.list({ workspaceId });
      expect(teams.map(({ key, name }) => [key, name])).toEqual([
        ['ACM', 'Acme Labs'],
        ['ENG', 'Engineering'],
      ]);
      expect(teams[1]!.statuses.map(({ name, category }) => [name, category])).toEqual([
        ['Backlog', 'backlog'],
        ['Todo', 'unstarted'],
        ['In Progress', 'started'],
        ['Done', 'completed'],
        ['Canceled', 'canceled'],
      ]);
    });

    it('refuses taken or malformed keys', async () => {
      await expect(
        alice.rpc.teams.create({ workspaceId, name: 'Again', key: 'ENG' }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
      await expect(
        alice.rpc.teams.create({ workspaceId, name: 'Bad', key: '1AB' }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });
  });

  describe('lifecycle', () => {
    it('numbers issues per team and starts them in Todo', async () => {
      const first = await alice.rpc.issues.create({ teamId: team.id, title: 'Set up CI' });
      const second = await bob.rpc.issues.create({ teamId: team.id, title: 'Write docs' });
      expect(first).toMatchObject({
        identifier: `ENG-${first.number}`,
        statusId: statusNamed('Todo'),
        priority: 0,
        creatorId: alice.id,
        assigneeId: null,
        commentCount: 0,
      });
      expect(second.number).toBe(first.number + 1);
      expect(
        await bob.rpc.issues.find({ workspaceId, identifier: first.identifier.toLowerCase() }),
      ).toMatchObject({ id: first.id });
    });

    it('records when an issue is completed or canceled', async () => {
      const issue = await alice.rpc.issues.create({ teamId: team.id, title: 'Ship it' });
      const done = await alice.rpc.issues.update({
        issueId: issue.id,
        statusId: statusNamed('Done'),
      });
      expect(done.completedAt).toBeInstanceOf(Date);
      const reopened = await alice.rpc.issues.update({
        issueId: issue.id,
        statusId: statusNamed('In Progress'),
      });
      expect(reopened).toMatchObject({ completedAt: null, canceledAt: null });
      const [otherTeam] = await alice.rpc.teams.list({ workspaceId });
      await expect(
        alice.rpc.issues.update({ issueId: issue.id, statusId: otherTeam!.statuses[0]!.id }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('assigns people and bots, labels, due dates and priority', async () => {
      const bot = await owner.rpc.bots.create({ workspaceId, name: 'Fixer' });
      const label = await alice.rpc.labels.create({ workspaceId, name: 'bug', color: '#ef4444' });
      const issue = await alice.rpc.issues.create({
        teamId: team.id,
        title: 'Crash on start',
        assigneeId: bot.id,
        labelIds: [label.id, label.id],
        priority: 1,
        dueDate: '2027-01-15',
      });
      expect(issue).toMatchObject({
        assigneeId: bot.id,
        labelIds: [label.id],
        priority: 1,
        dueDate: '2027-01-15',
      });
      const cleared = await alice.rpc.issues.update({
        issueId: issue.id,
        assigneeId: null,
        labelIds: [],
        dueDate: null,
      });
      expect(cleared).toMatchObject({ assigneeId: null, labelIds: [], dueDate: null });

      const outsider = await t.signUp('issues-outsider@example.com');
      const { id: outsiderId } = await outsider.rpc.users.me();
      await expect(
        alice.rpc.issues.update({ issueId: issue.id, assigneeId: outsiderId }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      await expect(outsider.rpc.issues.get({ issueId: issue.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });

    it('records what changed, merging quick edits by the same person', async () => {
      const issue = await alice.rpc.issues.create({ teamId: team.id, title: 'Track me' });
      await alice.rpc.issues.update({ issueId: issue.id, statusId: statusNamed('In Progress') });
      await alice.rpc.issues.update({ issueId: issue.id, statusId: statusNamed('Done') });
      await alice.rpc.issues.update({ issueId: issue.id, priority: 2 });
      await alice.rpc.issues.update({ issueId: issue.id, priority: 0 });
      await bob.rpc.issues.update({ issueId: issue.id, assigneeId: alice.id, title: 'Tracked' });

      const activity = await alice.rpc.issues.activity({ issueId: issue.id });
      expect(
        activity.map(({ actorId, field, from, to }) => ({ actorId, field, from, to })),
      ).toEqual([
        { actorId: alice.id, field: 'created', from: null, to: null },
        {
          actorId: alice.id,
          field: 'status',
          from: statusNamed('Todo'),
          to: statusNamed('Done'),
        },
        { actorId: bob.id, field: 'title', from: 'Track me', to: 'Tracked' },
        { actorId: bob.id, field: 'assignee', from: null, to: alice.id },
      ]);
    });

    it('nests sub-issues without cycles', async () => {
      const parent = await alice.rpc.issues.create({ teamId: team.id, title: 'Launch' });
      const child = await alice.rpc.issues.create({
        teamId: team.id,
        title: 'Landing page',
        parentId: parent.id,
      });
      expect((await alice.rpc.issues.get({ issueId: parent.id })).subIssueCount).toBe(1);
      expect(
        (await alice.rpc.issues.list({ workspaceId, parentId: parent.id })).map(({ id }) => id),
      ).toEqual([child.id]);
      await expect(
        alice.rpc.issues.update({ issueId: parent.id, parentId: child.id }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      await expect(
        alice.rpc.issues.update({ issueId: parent.id, parentId: parent.id }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('filters and orders lists', async () => {
      const urgent = await bob.rpc.issues.create({
        teamId: team.id,
        title: 'Filter me urgent',
        priority: 1,
        assigneeId: bob.id,
      });
      const plain = await bob.rpc.issues.create({
        teamId: team.id,
        title: 'Filter me plain',
        assigneeId: bob.id,
      });
      const low = await bob.rpc.issues.create({
        teamId: team.id,
        title: 'Filter me low',
        priority: 4,
        assigneeId: bob.id,
      });
      const mine = await bob.rpc.issues.list({
        workspaceId,
        assigneeId: bob.id,
        query: 'filter me',
      });
      expect(mine.map(({ id }) => id)).toEqual([urgent.id, low.id, plain.id]);
      expect(
        await bob.rpc.issues.list({ workspaceId, query: 'filter me', categories: ['completed'] }),
      ).toEqual([]);
      expect(await bob.rpc.issues.list({ workspaceId, query: '100%' })).toEqual([]);
      expect(
        (await bob.rpc.issues.list({ workspaceId, query: 'filter me', priority: 4 })).map(
          ({ id }) => id,
        ),
      ).toEqual([low.id]);
    });

    it('lets only the creator or admins delete, and hides its discussion', async () => {
      const issue = await alice.rpc.issues.create({ teamId: team.id, title: 'Temporary' });
      await alice.rpc.messages.send({ channelId: issue.channelId, body: 'gone soon' });
      await expect(bob.rpc.issues.delete({ issueId: issue.id })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await owner.rpc.issues.delete({ issueId: issue.id });
      await expect(alice.rpc.issues.get({ issueId: issue.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      const [message] = await alice.rpc.messages.list({ channelId: issue.channelId });
      expect(message).toMatchObject({ body: '', deletedAt: expect.any(Date) });
    });

    it('never replays the text of a deleted issue, edits included', async () => {
      const issue = await alice.rpc.issues.create({ teamId: team.id, title: 'First secret' });
      const after = (await alice.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;
      await alice.rpc.issues.update({
        issueId: issue.id,
        title: 'Second secret',
        description: 'Third secret',
      });
      await alice.rpc.issues.delete({ issueId: issue.id });

      const events = await alice.rpc.events.list({ workspaceId, after });
      expect(events.map(({ type }) => type)).toEqual(['issue.updated', 'issue.deleted']);
      expect(JSON.stringify(events)).not.toContain('secret');
    });
  });

  describe('discussion', () => {
    it('lets every member comment without joining, and keeps it out of channel lists', async () => {
      const issue = await alice.rpc.issues.create({ teamId: team.id, title: 'Discuss' });
      await bob.rpc.messages.send({ channelId: issue.channelId, body: 'I can help' });
      expect((await bob.rpc.issues.get({ issueId: issue.id })).commentCount).toBe(1);
      const channels = await bob.rpc.channels.list({ workspaceId });
      expect(channels.some(({ id }) => id === issue.channelId)).toBe(false);
      await expect(
        bob.rpc.channels.update({ channelId: issue.channelId, topic: 'x' }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('notifies assignees, creators and commenters, and people assigned', async () => {
      const device = (person: string) => `https://push.example.com/issues-${person}`;
      const pushed = (person: string) =>
        t.pushed
          .filter((push) => push.endpoint === device(person))
          .map(({ payload }) => payload)
          .filter(({ title }) => title.endsWith('Fix login'));
      for (const [person, client] of [
        ['alice', alice],
        ['bob', bob],
      ] as const)
        await client.rpc.notifications.subscribe({
          endpoint: device(person),
          keys: { p256dh: 'k', auth: 'a' },
        });

      const issue = await alice.rpc.issues.create({
        teamId: team.id,
        title: 'Fix login',
        assigneeId: bob.id,
      });
      await vi.waitFor(() => expect(pushed('bob')).toHaveLength(1));
      expect(pushed('bob')[0]).toEqual({
        title: `${issue.identifier} Fix login`,
        body: `${alice.name} assigned this to you`,
        url: `/acme-issues/issue/${issue.identifier}`,
        tag: issue.identifier,
        event: {
          type: 'assignment',
          workspaceId,
          issueId: issue.id,
          identifier: issue.identifier,
          title: 'Fix login',
          actor: { id: alice.id, name: alice.name },
        },
        badge: (await bob.rpc.inbox.unreadCount({ workspaceId })).count,
      });

      const comment = await bob.rpc.messages.send({
        channelId: issue.channelId,
        body: 'Looking now',
      });
      await vi.waitFor(() => expect(pushed('alice')).toHaveLength(1));
      expect(pushed('alice')[0]).toMatchObject({
        title: `${issue.identifier} Fix login`,
        body: `${bob.name}: Looking now`,
        url: `/acme-issues/issue/${issue.identifier}`,
        event: {
          type: 'comment',
          messageId: comment.id,
          issueId: issue.id,
          identifier: issue.identifier,
          title: 'Fix login',
        },
      });
    });
  });

  it('announces changes in the event log', async () => {
    const after = (await bob.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;
    const issue = await alice.rpc.issues.create({ teamId: team.id, title: 'Logged' });
    await alice.rpc.issues.update({ issueId: issue.id, priority: 2, title: 'Logged!' });
    const events = await bob.rpc.events.list({ workspaceId, after });
    expect(events).toMatchObject([
      { type: 'issue.created', data: { issueId: issue.id, identifier: issue.identifier } },
      { type: 'issue.updated', data: { issueId: issue.id, fields: ['title', 'priority'] } },
    ]);
  });
});
