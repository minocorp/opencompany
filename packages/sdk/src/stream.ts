import type { Client, Inputs, Outputs } from './client.ts';

export type MessageStream = {
  readonly message: Outputs['messages']['send'];
  write(text: string): void;
  flush(): Promise<void>;
  finish(
    final?: Omit<Inputs['messages']['finish'], 'messageId'>,
  ): Promise<Outputs['messages']['finish']>;
};

export async function streamMessage(
  client: Client,
  input: Omit<Inputs['messages']['send'], 'streaming' | 'body'>,
  options: { interval?: number } = {},
): Promise<MessageStream> {
  const message = await client.messages.send({ ...input, body: '', streaming: true });
  const interval = options.interval ?? 250;
  let sent = 0;
  let buffer = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let flushing: Promise<void> = Promise.resolve();

  const send = async () => {
    while (buffer) {
      const text = buffer.slice(0, 8000);
      const { length } = await client.messages.append({
        messageId: message.id,
        offset: sent,
        text,
      });
      buffer = buffer.slice(text.length);
      sent = length;
    }
  };

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    flushing = flushing.then(send);
    return flushing;
  };

  return {
    message,
    write(text) {
      buffer += text;
      timer ??= setTimeout(() => void flush(), interval);
    },
    flush,
    async finish(final = {}) {
      await flush();
      return client.messages.finish({ messageId: message.id, ...final });
    },
  };
}
