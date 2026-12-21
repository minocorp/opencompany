import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createHarness, type Harness } from './testing/harness.ts';

describe('web app', () => {
  let fetch: Awaited<ReturnType<Harness['startInstance']>>['fetch'];

  beforeAll(async () => {
    const root = await mkdtemp(join(tmpdir(), 'opencompany-web-'));
    await mkdir(join(root, 'assets'));
    await writeFile(join(root, 'index.html'), '<!doctype html><title>app</title>');
    await writeFile(join(root, 'embed.html'), '<!doctype html><title>editor</title>');
    await writeFile(join(root, 'assets', 'main-abc123.js'), 'console.log(1)');
    await writeFile(join(root, 'sw.js'), 'self.skipWaiting()');
    const harness = await createHarness();
    ({ fetch } = await harness.startInstance({ webRoot: root }));
  });

  it('serves the app shell for client routes without caching it', async () => {
    const response = await fetch('/acme/c/123?thread=1');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(await response.text()).toContain('<title>app</title>');
    expect(response.headers.get('content-security-policy')).toBeNull();
  });

  it('serves the page editor for the app with a policy that keeps it to this server', async () => {
    const response = await fetch('/embed/editor/0190f2d4-8a3b-7c1d-9e2f-3a4b5c6d7e8f');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-cache');
    expect(await response.text()).toContain('<title>editor</title>');
    const policy = response.headers.get('content-security-policy') ?? '';
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("connect-src 'none'");
    expect(policy).toContain('opencompany-file:');
    expect((await fetch('/embed.html')).headers.get('content-security-policy')).toBe(policy);
    expect((await fetch('/embed/other')).status).toBe(404);
  });

  it('caches hashed assets forever', async () => {
    const response = await fetch('/assets/main-abc123.js');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('immutable');
  });

  it('serves other public files without caching them', async () => {
    const response = await fetch('/sw.js');
    expect(await response.text()).toBe('self.skipWaiting()');
    expect(response.headers.get('cache-control')).toBe('no-cache');
  });

  it('leaves unknown assets and API paths as not found', async () => {
    expect((await fetch('/assets/missing.js')).status).toBe(404);
    expect((await fetch('/api/nope')).status).toBe(404);
    expect((await fetch('/rpc/nope')).status).toBe(404);
  });
});
