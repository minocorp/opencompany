import { beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { addDays, today, weekStart } from './lib/dates.ts';
import { createHarness, type Harness, type Member } from './testing/harness.ts';

describe('planning', () => {
  let t: Harness;
  let owner: Member;
  let alice: Member;
  let bob: Member;
  let workspaceId: string;
  let team: Awaited<ReturnType<typeof owner.rpc.teams.create>>;

  const join = () => t.join(owner, workspaceId);

  const status = (name: string) => team.statuses.find((entry) => entry.name === name)!.id;

  beforeAll(async () => {
    t = await createHarness();
    const founder = await t.signUp('planning-owner@example.com');
    workspaceId = (await founder.rpc.workspaces.create({ name: 'Acme', slug: 'acme-planning' })).id;
    owner = { ...founder, ...(await founder.rpc.users.me()) };
    [alice, bob] = [await join(), await join()];
    team = await owner.rpc.teams.create({ workspaceId, name: 'Engineering', key: 'eng' });
  });

  describe('projects', () => {
    it('tracks progress from its issues and health from its latest update', async () => {
      const project = await alice.rpc.projects.create({
        workspaceId,
        name: 'Launch',
        leadId: bob.id,
        startDate: '2027-01-04',
        targetDate: '2027-02-26',
      });
      expect(project).toMatchObject({
        status: 'planned',
        scope: 0,
        health: null,
        creatorId: alice.id,
      });

      const issue = (title: string, statusName: string) =>
        alice.rpc.issues.create({
          teamId: team.id,
          title,
          statusId: status(statusName),
          projectId: project.id,
        });
      await issue('Pricing page', 'Done');
      await issue('Signup flow', 'In Progress');
      await issue('Press kit', 'Todo');
      await issue('Old idea', 'Canceled');

      await bob.rpc.projectUpdates.create({
        projectId: project.id,
        health: 'at_risk',
        body: 'Late',
      });
      await bob.rpc.projectUpdates.create({
        projectId: project.id,
        health: 'on_track',
        body: 'Back',
      });

      expect(await bob.rpc.projects.get({ projectId: project.id })).toMatchObject({
        scope: 3,
        started: 1,
        completed: 1,
        health: 'on_track',
      });
      expect(
        (await bob.rpc.issues.list({ workspaceId, projectId: project.id })).map(
          ({ title }) => title,
        ),
      ).toHaveLength(4);
    });

    it('lists started projects first', async () => {
      const started = await alice.rpc.projects.create({
        workspaceId,
        name: 'Now',
        status: 'started',
      });
      const projects = await bob.rpc.projects.list({ workspaceId });
      expect(projects[0]!.id).toBe(started.id);
    });

    it('checks dates, leads and the workspace of an issue project', async () => {
      const project = await alice.rpc.projects.create({ workspaceId, name: 'Checks' });
      await expect(
        alice.rpc.projects.update({
          projectId: project.id,
          startDate: '2027-03-01',
          targetDate: '2027-02-01',
        }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

      const stranger = await t.signUp('planning-stranger@example.com');
      const { id: strangerId } = await stranger.rpc.users.me();
      await expect(
        alice.rpc.projects.update({ projectId: project.id, leadId: strangerId }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

      const elsewhere = await stranger.rpc.workspaces.create({ name: 'Other', slug: 'other-plan' });
      const foreign = await stranger.rpc.projects.create({ workspaceId: elsewhere.id, name: 'X' });
      await expect(
        alice.rpc.issues.create({ teamId: team.id, title: 'Nope', projectId: foreign.id }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      await expect(stranger.rpc.projects.get({ projectId: project.id })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    });

    it('lets only the creator or admins delete, and keeps the issues', async () => {
      const project = await alice.rpc.projects.create({ workspaceId, name: 'Temporary' });
      const issue = await alice.rpc.issues.create({
        teamId: team.id,
        title: 'Survivor',
        projectId: project.id,
      });
      const update = await alice.rpc.projectUpdates.create({
        projectId: project.id,
        health: 'off_track',
        body: 'Stuck',
      });
      await expect(bob.rpc.projectUpdates.delete({ updateId: update.id })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await expect(bob.rpc.projects.delete({ projectId: project.id })).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await owner.rpc.projects.delete({ projectId: project.id });
      expect(await alice.rpc.issues.get({ issueId: issue.id })).toMatchObject({ projectId: null });
    });

    it('never replays the text of a deleted project, edits included', async () => {
      const project = await alice.rpc.projects.create({ workspaceId, name: 'First secret' });
      const after = (await alice.rpc.events.list({ workspaceId, limit: 500 })).at(-1)!.seq;
      await alice.rpc.projects.update({
        projectId: project.id,
        name: 'Second secret',
        description: 'Third secret',
      });
      await alice.rpc.projects.delete({ projectId: project.id });

      const events = await alice.rpc.events.list({ workspaceId, after });
      expect(events.map(({ type }) => type)).toEqual(['project.updated', 'project.deleted']);
      expect(JSON.stringify(events)).not.toContain('secret');
    });
  });

  describe('cycles', () => {
    const monday = weekStart(today());
    let cycles: Awaited<ReturnType<typeof owner.rpc.cycles.list>>;

    beforeAll(async () => {
      team = await owner.rpc.teams.create({ workspaceId, name: 'Platform', key: 'plat' });
    });

    it('schedules the current cycle and two more when turned on', async () => {
      const updated = await alice.rpc.teams.update({ teamId: team.id, cycles: { weeks: 1 } });
      expect(updated).toMatchObject({ cycleWeeks: 1, cyclesStartOn: monday });
      cycles = await alice.rpc.cycles.list({ teamId: team.id });
      expect(cycles.map(({ number, startsOn, endsOn }) => [number, startsOn, endsOn])).toEqual([
        [1, monday, addDays(monday, 7)],
        [2, addDays(monday, 7), addDays(monday, 14)],
        [3, addDays(monday, 14), addDays(monday, 21)],
      ]);
    });

    it('reads cycles without locking them when nothing is due', async () => {
      const transaction = vi.spyOn(t.db, 'transaction');
      try {
        await alice.rpc.cycles.list({ teamId: team.id });
        expect(transaction).not.toHaveBeenCalled();
      } finally {
        transaction.mockRestore();
      }
    });

    it('starts cycles on the Monday of the person who turns them on', async () => {
      await bob.rpc.users.updateProfile({
        timeZone: 'Pacific/Kiritimati',
        timeZoneAutomatic: false,
      });
      const east = await owner.rpc.teams.create({ workspaceId, name: 'East', key: 'east' });
      vi.useFakeTimers({ now: new Date('2027-01-03T12:00:00Z'), toFake: ['Date'] });
      try {
        expect(await bob.rpc.teams.update({ teamId: east.id, cycles: { weeks: 1 } })).toMatchObject(
          { cyclesStartOn: '2027-01-04' },
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('accepts only open cycles of the same team', async () => {
      const other = await alice.rpc.teams.create({ workspaceId, name: 'Design', key: 'des' });
      await expect(
        alice.rpc.issues.create({ teamId: other.id, title: 'Wrong', cycleId: cycles[0]!.id }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });

    it('moves only cycles that have not started when the length changes', async () => {
      await alice.rpc.teams.update({ teamId: team.id, cycles: { weeks: 2 } });
      const listed = await alice.rpc.cycles.list({ teamId: team.id });
      const [current, ...upcoming] = listed.filter(({ closedAt }) => !closedAt);
      expect(current).toMatchObject({ startsOn: monday, endsOn: addDays(monday, 7) });
      expect(upcoming.map(({ startsOn, endsOn }) => [startsOn, endsOn])).toEqual([
        [addDays(monday, 7), addDays(monday, 21)],
        [addDays(monday, 21), addDays(monday, 35)],
      ]);
    });

    it('drops upcoming cycles and closes the current one when turned off', async () => {
      const updated = await alice.rpc.teams.update({ teamId: team.id, cycles: null });
      expect(updated).toMatchObject({ cycleWeeks: null, cyclesStartOn: null });
      const listed = await alice.rpc.cycles.list({ teamId: team.id });
      expect(listed.every(({ closedAt }) => closedAt)).toBe(true);
      expect(listed.every(({ startsOn }) => startsOn <= today())).toBe(true);
    });

    it('carries unfinished issues into the next cycle when one ends', async () => {
      const infra = await owner.rpc.teams.create({ workspaceId, name: 'Infra', key: 'inf' });
      team = infra;
      await alice.rpc.teams.update({ teamId: team.id, cycles: { weeks: 1 } });
      const [current, next] = await alice.rpc.cycles.list({ teamId: team.id });
      const done = await alice.rpc.issues.create({
        teamId: team.id,
        title: 'Finished',
        statusId: status('Done'),
        cycleId: current!.id,
      });
      const open = await alice.rpc.issues.create({
        teamId: team.id,
        title: 'Unfinished',
        cycleId: current!.id,
      });
      expect((await alice.rpc.cycles.list({ teamId: team.id }))[0]).toMatchObject({
        scope: 2,
        completed: 1,
      });

      await t.cycleClock.tick(new Date(`${addDays(monday, 7)}T09:00:00Z`));

      const listed = await alice.rpc.cycles.list({ teamId: team.id });
      expect(listed[0]).toMatchObject({ closedAt: expect.any(Date), scope: 2, completed: 1 });
      expect(listed.filter(({ closedAt }) => !closedAt)).toHaveLength(3);
      expect(await alice.rpc.issues.get({ issueId: done.id })).toMatchObject({
        cycleId: current!.id,
      });
      expect(await alice.rpc.issues.get({ issueId: open.id })).toMatchObject({ cycleId: next!.id });
      expect((await alice.rpc.issues.activity({ issueId: open.id })).at(-1)).toMatchObject({
        field: 'cycle',
        actorId: null,
        from: current!.id,
        to: next!.id,
      });
      await expect(
        alice.rpc.issues.update({ issueId: open.id, cycleId: current!.id }),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    });
  });
});
