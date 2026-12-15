import { existsSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import electronPath from 'electron';
import { eq } from 'drizzle-orm';
import { desktopConnections } from '@opencompany/db/schema';
import { createHarness } from '@opencompany/server/testing';
import { _electron, type ElectronApplication, type Page } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

// Drives the built app against a real HTTP server backed by the test harness. Set
// OPENCOMPANY_DESKTOP_EXECUTABLE to a packaged app's executable to test that instead.

const appDir = fileURLToPath(new URL('..', import.meta.url));
const webRoot = fileURLToPath(new URL('../../web/dist', import.meta.url));

type Harness = Awaited<ReturnType<typeof createHarness>>;
type Instance = Awaited<ReturnType<Harness['startInstance']>>;

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function profile(server?: string) {
  const dir = await mkdtemp(join(tmpdir(), 'opencompany-desktop-'));
  if (server)
    await writeFile(
      join(dir, 'settings.json'),
      JSON.stringify({ servers: [{ url: server }], current: 0 }),
    );
  return dir;
}

type Recorded = { shown: { title: string; body: string }[]; opened: string[] };

async function launch(dir: string) {
  const packaged = process.env.OPENCOMPANY_DESKTOP_EXECUTABLE;
  const app = await _electron.launch({
    executablePath: packaged ?? (electronPath as unknown as string),
    args: packaged ? [] : [appDir],
    env: { ...process.env, OPENCOMPANY_PROFILE: dir },
  });
  // Record what would reach the system instead of showing it.
  await app.evaluate(({ Notification, shell }) => {
    const recorded = { shown: [], opened: [], notes: [] } as unknown as Recorded & {
      notes: unknown[];
    };
    Object.assign(globalThis, { recorded });
    Notification.prototype.show = function (this: Electron.Notification) {
      recorded.shown.push({ title: this.title, body: this.body });
      recorded.notes.push(this);
    };
    shell.openExternal = async (url: string) => void recorded.opened.push(url);
  });
  return app;
}

const recorded = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as unknown as { recorded: Recorded }).recorded);

const deliverLink = (app: ElectronApplication, link: string) =>
  app.evaluate(({ app }, url) => app.emit('second-instance', {}, ['opencompany', url]), link);

const signIn = (page: Page, email: string) =>
  page.evaluate(
    (email) =>
      fetch('/auth/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: 'correct-horse-battery' }),
      }).then((response) => response.status),
    email,
  );

const viewer = (page: Page) =>
  page.evaluate(() =>
    fetch('/rpc/users/me', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    }).then(async (response) =>
      response.ok ? ((await response.json()) as { json: { email: string } }).json.email : null,
    ),
  );

describe('desktop app', () => {
  let t: Harness;
  let server: Instance;
  let origin: string;
  let alice: Awaited<ReturnType<Instance['signUp']>> & { id: string };
  let bob: Awaited<ReturnType<Instance['signUp']>> & { id: string };
  let channelId: string;
  const running: ElectronApplication[] = [];

  async function start(dir: string) {
    const app = await launch(dir);
    running.push(app);
    return { app, page: await app.firstWindow() };
  }

  beforeAll(async () => {
    if (!existsSync(join(webRoot, 'index.html')))
      throw new Error('Build the web app first: pnpm --filter @opencompany/web build');
    t = await createHarness();
    const port = await freePort();
    origin = `http://127.0.0.1:${port}`;
    server = await t.startInstance({ webRoot, publicOrigin: origin });
    await server.listen(port);

    const person = async (email: string) => {
      const signedUp = await server.signUp(email);
      return { ...signedUp, id: (await signedUp.rpc.users.me()).id };
    };
    alice = await person('alice@example.com');
    bob = await person('bob@example.com');
    const { id: workspaceId } = await alice.rpc.workspaces.create({ name: 'Acme', slug: 'acme' });
    const { token } = await alice.rpc.invitations.create({ workspaceId });
    await bob.rpc.invitations.accept({ token });
    channelId = (await alice.rpc.channels.create({ workspaceId, name: 'general' })).id;
    await bob.rpc.channels.join({ channelId });
  });

  afterEach(async () => {
    for (const app of running.splice(0)) await app.close();
  });

  afterAll(async () => {
    await server?.lifecycle.shutdown();
  });

  it('asks for the server on first run and accepts only opencompany', async () => {
    const { page } = await start(await profile());
    expect(page.url()).toMatch(/pages\/setup\.html/);
    expect(await page.evaluate(() => 'opencompanyDesktop' in window)).toBe(false);

    await page.fill('#address', 'http://127.0.0.1:1');
    await page.click('#submit');
    await expect.poll(() => page.textContent('#error')).toMatch(/Couldn’t reach/);

    await page.fill('#address', origin);
    await page.click('#submit');
    await page.waitForURL(`${origin}/sign-in**`);
    expect(await page.evaluate(() => 'opencompanyDesktop' in window)).toBe(true);
    expect(await page.evaluate(() => 'opencompanyPage' in window)).toBe(false);
  });

  it('shows notifications while away from the window, and keeps browsers quiet', async () => {
    const browser = 'https://push.example.com/alice-browser';
    await alice.rpc.notifications.subscribe({
      endpoint: browser,
      keys: { p256dh: 'BKey', auth: 'secret' },
    });
    const pushed = () => t.pushed.filter(({ endpoint }) => endpoint === browser).length;

    const { app, page } = await start(await profile(origin));
    expect(await signIn(page, 'alice@example.com')).toBe(200);
    await page.goto(`${origin}/acme/c/${channelId}`);
    await vi.waitFor(
      async () => {
        const rows = await t.db
          .select()
          .from(desktopConnections)
          .where(eq(desktopConnections.userId, alice.id));
        expect(rows).toHaveLength(1);
      },
      { timeout: 15_000 },
    );
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.hide());

    await bob.rpc.messages.send({ channelId, body: `hey <@${alice.id}>` });
    await expect
      .poll(async () => (await recorded(app)).shown)
      .toEqual([{ title: '#general', body: 'bob: hey @alice' }]);
    expect(pushed()).toBe(0);

    // A direct message counts on the badge, and its notification opens it.
    const direct = await bob.rpc.channels.openDirect({
      workspaceId: (await alice.rpc.workspaces.list())[0]!.id,
      userIds: [alice.id],
    });
    await bob.rpc.messages.send({ channelId: direct.id, body: 'psst' });
    await expect.poll(async () => (await recorded(app)).shown.length).toBe(2);
    if (process.platform !== 'win32')
      await expect.poll(() => app.evaluate(({ app }) => app.getBadgeCount())).toBe(1);
    await app.evaluate(() => {
      const { notes } = (globalThis as unknown as { recorded: { notes: Electron.Notification[] } })
        .recorded;
      notes.at(-1)!.emit('click');
    });
    await page.waitForURL(`${origin}/acme/c/${direct.id}`);
    expect(
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isVisible()),
    ).toBe(true);

    // Locking the screen counts as away: browsers get push again.
    await app.evaluate(({ powerMonitor }) => powerMonitor.emit('lock-screen'));
    await vi.waitFor(async () => {
      const [row] = await t.db
        .select({ away: desktopConnections.away })
        .from(desktopConnections)
        .where(eq(desktopConnections.userId, alice.id));
      expect(row?.away).toBe(true);
    });
    await bob.rpc.messages.send({ channelId, body: `still there <@${alice.id}>` });
    await vi.waitFor(() => expect(pushed()).toBe(1));
  });

  it('turning notifications off in settings stops them and lets browsers notify', async () => {
    const { app, page } = await start(await profile(origin));
    await signIn(page, 'alice@example.com');
    await page.goto(`${origin}/acme/settings/preferences`);
    const toggle = page.getByRole('switch', { name: 'Desktop notifications' });
    await expect.poll(() => toggle.getAttribute('aria-checked')).toBe('true');
    await toggle.click();
    await expect.poll(() => toggle.getAttribute('aria-checked')).toBe('false');
    await vi.waitFor(async () => {
      const rows = await t.db
        .select()
        .from(desktopConnections)
        .where(eq(desktopConnections.userId, alice.id));
      expect(rows).toHaveLength(0);
    });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.hide());
    await bob.rpc.messages.send({ channelId, body: `quiet <@${alice.id}>` });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect((await recorded(app)).shown).toEqual([]);
    await toggle.click();
  });

  it('opens other sites in the system browser and stays on the server', async () => {
    const { app, page } = await start(await profile(origin));
    await signIn(page, 'alice@example.com');
    await page.goto(`${origin}/acme/c/${channelId}`);
    const here = page.url();

    await page.evaluate(() => (location.href = 'https://example.com/elsewhere'));
    await page.evaluate(() => window.open('https://example.com/popup'));
    await page.evaluate(() => window.open('file:///etc/passwd'));
    await expect
      .poll(async () => (await recorded(app)).opened)
      .toEqual(['https://example.com/elsewhere', 'https://example.com/popup']);
    expect(page.url()).toBe(here);
    expect(app.windows()).toHaveLength(1);

    await deliverLink(app, `opencompany://open?path=${encodeURIComponent('/acme/inbox')}`);
    await page.waitForURL(`${origin}/acme/inbox`);
  });

  it('signs in with google through the system browser', async () => {
    t.googleAccounts.set('carol', {
      subject: 'g-carol',
      email: 'carol@example.com',
      emailVerified: true,
      name: 'Carol',
    });
    const { app, page } = await start(await profile(origin));
    await page.waitForURL(`${origin}/sign-in**`);
    await page.evaluate(() => (location.href = '/auth/google?redirect=%2F'));
    await expect.poll(async () => (await recorded(app)).opened).toHaveLength(1);
    const [opened] = (await recorded(app)).opened;
    expect(new URL(opened!).searchParams.get('client')).toBe('desktop');

    // Play the system browser: Google sends it back to the server, which sends it to the app.
    const begin = await fetch(opened!, { redirect: 'manual' });
    const state = new URL(begin.headers.get('location')!).searchParams.get('state');
    const flow = begin.headers.get('set-cookie')!.split(';')[0]!;
    const callback = await fetch(`${origin}/auth/google/callback?code=carol&state=${state}`, {
      redirect: 'manual',
      headers: { cookie: flow },
    });
    const link = callback.headers.get('location')!;
    expect(link).toMatch(/^opencompany:\/\/auth\?code=/);

    await deliverLink(app, 'opencompany://auth?code=forged&redirect=%2F');
    await page.waitForURL(`${origin}/sign-in?error=google_failed`);
    expect(await viewer(page)).toBeNull();

    // The forged attempt used up the verifier, so start again for the real one.
    await page.evaluate(() => (location.href = '/auth/google?redirect=%2F'));
    await expect.poll(async () => (await recorded(app)).opened).toHaveLength(2);
    const again = (await recorded(app)).opened[1]!;
    const begin2 = await fetch(again, { redirect: 'manual' });
    const state2 = new URL(begin2.headers.get('location')!).searchParams.get('state');
    const callback2 = await fetch(`${origin}/auth/google/callback?code=carol&state=${state2}`, {
      redirect: 'manual',
      headers: { cookie: begin2.headers.get('set-cookie')!.split(';')[0]! },
    });
    await deliverLink(app, callback2.headers.get('location')!);
    // Carol has no workspace yet, so the app takes her to create one.
    await page.waitForURL(`${origin}/new`);
    expect(await viewer(page)).toBe('carol@example.com');
  });

  it('shows what went wrong when the server is unreachable', async () => {
    const { page } = await start(await profile('http://127.0.0.1:1'));
    await page.waitForURL(/pages\/offline\.html/);
    await page.click('#change');
    await page.waitForURL(/pages\/setup\.html/);
    expect(await page.inputValue('#address')).toBe('http://127.0.0.1:1');
  });
});
