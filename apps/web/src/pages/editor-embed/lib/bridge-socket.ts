import { fromBase64, toBase64 } from './base64.ts';
import type { Host } from './host.ts';
import type { SocketEvent } from './protocol.ts';

type Handler = ((event: Event) => void) | null;

const bytesOf = (data: string | ArrayBufferLike | ArrayBufferView) =>
  typeof data === 'string'
    ? new TextEncoder().encode(data)
    : ArrayBuffer.isView(data)
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      : new Uint8Array(data);

export function bridgeSocket(host: Host) {
  return class BridgeSocket extends EventTarget {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;

    readonly id = crypto.randomUUID();
    readonly url: string;
    readonly protocol = '';
    binaryType: BinaryType = 'arraybuffer';
    readyState: number = BridgeSocket.CONNECTING;
    onopen: Handler = null;
    onmessage: Handler = null;
    onclose: Handler = null;
    onerror: Handler = null;
    private readonly unlisten: () => void;

    constructor(url: string | URL, protocols: string | string[] = []) {
      super();
      this.url = String(url);
      this.unlisten = host.listen((message) => {
        if ('id' in message && message.id === this.id) this.receive(message);
      });
      host.post({
        type: 'socket.open',
        id: this.id,
        url: this.url,
        protocols: typeof protocols === 'string' ? [protocols] : protocols,
      });
    }

    send(data: string | ArrayBufferLike | ArrayBufferView) {
      if (this.readyState === BridgeSocket.CONNECTING)
        throw new DOMException('The socket is still connecting', 'InvalidStateError');
      if (this.readyState !== BridgeSocket.OPEN) return;
      host.post({ type: 'socket.send', id: this.id, data: toBase64(bytesOf(data)) });
    }

    close(code?: number, reason?: string) {
      if (this.readyState >= BridgeSocket.CLOSING) return;
      this.readyState = BridgeSocket.CLOSING;
      host.post({
        type: 'socket.close',
        id: this.id,
        ...(code !== undefined && { code }),
        ...(reason !== undefined && { reason }),
      });
      queueMicrotask(() => this.finish(code ?? 1000, reason ?? ''));
    }

    private receive(message: SocketEvent) {
      switch (message.type) {
        case 'socket.opened':
          if (this.readyState !== BridgeSocket.CONNECTING) return;
          this.readyState = BridgeSocket.OPEN;
          this.emit(new Event('open'));
          return;
        case 'socket.message':
          if (this.readyState !== BridgeSocket.OPEN) return;
          this.emit(new MessageEvent('message', { data: fromBase64(message.data).buffer }));
          return;
        case 'socket.error':
          if (this.readyState === BridgeSocket.CLOSED) return;
          this.emit(new Event('error'));
          this.finish(1006, '');
          return;
        case 'socket.closed':
          this.finish(message.code, message.reason);
      }
    }

    private finish(code: number, reason: string) {
      if (this.readyState === BridgeSocket.CLOSED) return;
      this.readyState = BridgeSocket.CLOSED;
      this.unlisten();
      this.emit(new CloseEvent('close', { code, reason, wasClean: code === 1000 }));
    }

    private emit(event: Event) {
      this.dispatchEvent(event);
      const handlers: Record<string, Handler> = {
        open: this.onopen,
        message: this.onmessage,
        close: this.onclose,
        error: this.onerror,
      };
      handlers[event.type]?.call(this, event);
    }
  };
}
