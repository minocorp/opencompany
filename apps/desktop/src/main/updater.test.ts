import { beforeEach, expect, it, vi } from 'vite-plus/test';
import { shown } from './electron.fake.ts';
import { checkForUpdates } from './updater.ts';

const autoUpdater = vi.hoisted(() => ({ checkForUpdates: vi.fn() }));

vi.mock('electron', () => import('./electron.fake.ts'));
vi.mock('electron-updater', () => ({ default: { autoUpdater } }));

beforeEach(() => {
  shown.length = 0;
});

it('says when it could not check, instead of claiming to be up to date', async () => {
  autoUpdater.checkForUpdates.mockRejectedValue(new Error('offline'));
  await checkForUpdates();
  expect(shown.map(({ message }) => message)).toEqual(['Couldn’t check for updates']);
});

it('says an available update is downloading', async () => {
  autoUpdater.checkForUpdates.mockResolvedValue({
    isUpdateAvailable: true,
    updateInfo: { version: '2.0.0' },
  });
  await checkForUpdates();
  expect(shown.map(({ message }) => message)).toEqual(['Downloading opencompany 2.0.0']);
});

it('says when it is up to date', async () => {
  autoUpdater.checkForUpdates.mockResolvedValue({ isUpdateAvailable: false });
  await checkForUpdates();
  expect(shown.map(({ message }) => message)).toEqual(['opencompany is up to date']);
});
