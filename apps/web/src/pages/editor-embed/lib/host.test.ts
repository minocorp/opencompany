import { expect, test } from 'vite-plus/test';
import { connectHost } from './host.ts';
import type { HostMessage } from './protocol.ts';

test('the page posts to the app and hears what the app sends it', () => {
  const posted: unknown[] = [];
  const surroundings: Parameters<typeof connectHost>[0] = {
    webkit: {
      messageHandlers: { opencompanyEditor: { postMessage: (message) => posted.push(message) } },
    },
  };
  const host = connectHost(surroundings);
  const heard: HostMessage[] = [];
  const stop = host.listen((message) => heard.push(message));
  host.post({ type: 'mention', query: 'al' });
  surroundings.opencompanyEditor?.receive({ type: 'undo' });
  stop();
  surroundings.opencompanyEditor?.receive({ type: 'redo' });
  expect(posted).toEqual([{ type: 'mention', query: 'al' }]);
  expect(heard).toEqual([{ type: 'undo' }]);
});

test('posting outside the app goes nowhere', () => {
  expect(() => connectHost({}).post({ type: 'error', message: 'lost' })).not.toThrow();
});
