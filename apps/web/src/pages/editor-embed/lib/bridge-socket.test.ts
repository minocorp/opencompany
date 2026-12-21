import { expect, test } from 'vite-plus/test';
import { fromBase64, toBase64 } from './base64.ts';
import { bridgeSocket } from './bridge-socket.ts';
import type { EditorMessage, HostMessage } from './protocol.ts';

function fakeHost() {
  const posted: EditorMessage[] = [];
  const listeners = new Set<(message: HostMessage) => void>();
  return {
    posted,
    host: {
      post: (message: EditorMessage) => void posted.push(message),
      listen: (listener: (message: HostMessage) => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
    send: (message: HostMessage) => {
      for (const listener of listeners) listener(message);
    },
    listening: () => listeners.size,
  };
}

function record(socket: EventTarget) {
  const events: string[] = [];
  for (const type of ['open', 'message', 'close', 'error'])
    socket.addEventListener(type, (event) =>
      events.push(event instanceof CloseEvent ? `close ${event.code}` : type),
    );
  return events;
}

test('a socket asks the app to connect and opens when the app says so', () => {
  const app = fakeHost();
  const Socket = bridgeSocket(app.host);
  const socket = new Socket('wss://chat.example.com/collaboration');
  const events = record(socket);
  expect(app.posted).toEqual([
    {
      type: 'socket.open',
      id: socket.id,
      url: 'wss://chat.example.com/collaboration',
      protocols: [],
    },
  ]);
  expect(socket.readyState).toBe(Socket.CONNECTING);
  expect(() => socket.send(new Uint8Array([1]))).toThrow(DOMException);
  app.send({ type: 'socket.opened', id: 'someone-else' });
  expect(socket.readyState).toBe(Socket.CONNECTING);
  app.send({ type: 'socket.opened', id: socket.id });
  expect(socket.readyState).toBe(Socket.OPEN);
  expect(events).toEqual(['open']);
});

test('binary frames cross the bridge as base64 both ways', () => {
  const app = fakeHost();
  const Socket = bridgeSocket(app.host);
  const socket = new Socket('wss://chat.example.com/collaboration');
  app.send({ type: 'socket.opened', id: socket.id });
  const frame = new Uint8Array([0, 1, 2, 250, 255]);
  socket.send(frame);
  expect(app.posted.at(-1)).toEqual({ type: 'socket.send', id: socket.id, data: toBase64(frame) });
  const received: unknown[] = [];
  socket.onmessage = (event) => received.push((event as MessageEvent).data);
  app.send({ type: 'socket.message', id: socket.id, data: toBase64(frame) });
  expect(received).toHaveLength(1);
  expect(received[0]).toBeInstanceOf(ArrayBuffer);
  expect(new Uint8Array(received[0] as ArrayBuffer)).toEqual(frame);
});

test('base64 survives frames larger than one chunk', () => {
  const frame = Uint8Array.from({ length: 100_000 }, (_, index) => index % 256);
  expect(fromBase64(toBase64(frame))).toEqual(frame);
});

test('closing tells the app and finishes without waiting for it', async () => {
  const app = fakeHost();
  const Socket = bridgeSocket(app.host);
  const socket = new Socket('wss://chat.example.com/collaboration');
  const events = record(socket);
  app.send({ type: 'socket.opened', id: socket.id });
  socket.close();
  expect(socket.readyState).toBe(Socket.CLOSING);
  expect(app.posted.at(-1)).toEqual({ type: 'socket.close', id: socket.id });
  await Promise.resolve();
  expect(socket.readyState).toBe(Socket.CLOSED);
  app.send({ type: 'socket.closed', id: socket.id, code: 1000, reason: '' });
  expect(events).toEqual(['open', 'close 1000']);
  expect(app.listening()).toBe(0);
});

test('an error from the app is followed by an abnormal close', () => {
  const app = fakeHost();
  const Socket = bridgeSocket(app.host);
  const socket = new Socket('wss://chat.example.com/collaboration');
  const events = record(socket);
  app.send({ type: 'socket.error', id: socket.id });
  app.send({ type: 'socket.closed', id: socket.id, code: 1006, reason: '' });
  expect(events).toEqual(['error', 'close 1006']);
  expect(socket.readyState).toBe(Socket.CLOSED);
});

test('a close from the server reaches the socket with its code', () => {
  const app = fakeHost();
  const Socket = bridgeSocket(app.host);
  const socket = new Socket('wss://chat.example.com/collaboration');
  const events = record(socket);
  app.send({ type: 'socket.opened', id: socket.id });
  app.send({ type: 'socket.closed', id: socket.id, code: 4401, reason: 'Unauthorized' });
  expect(events).toEqual(['open', 'close 4401']);
  socket.send(new Uint8Array([1]));
  expect(app.posted.filter(({ type }) => type === 'socket.send')).toEqual([]);
});
