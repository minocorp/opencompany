import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { client } from '@/shared/api';
import { messageQuery, messagesQuery, repliesQuery, type Message } from '../api/messages.ts';

type Pages = InfiniteData<Message[], string | undefined>;

function replaceIn(pages: Pages, message: Message) {
  let found = false;
  const next = pages.pages.map((page) =>
    page.map((item) => {
      if (item.id !== message.id) return item;
      found = true;
      return message;
    }),
  );
  return found ? { ...pages, pages: next } : undefined;
}

function newestFirst(pages: Pages, message: Message): Pages {
  const replaced = replaceIn(pages, message);
  if (replaced) return replaced;
  const [first = [], ...rest] = pages.pages;
  if (first[0] && first[0].id > message.id) return pages;
  return { ...pages, pages: [[message, ...first], ...rest] };
}

function oldestFirst(pages: Pages, message: Message): Pages {
  const replaced = replaceIn(pages, message);
  if (replaced) return replaced;
  const last = pages.pages.at(-1) ?? [];
  if (last.at(-1) && last.at(-1)!.id > message.id) return pages;
  return { ...pages, pages: [...pages.pages.slice(0, -1), [...last, message]] };
}

export function storeMessage(queryClient: QueryClient, message: Message) {
  queryClient.setQueryData(messageQuery(message.id).queryKey, message);
  if (message.threadId)
    queryClient.setQueryData(repliesQuery(message.threadId).queryKey, (pages) =>
      pages ? oldestFirst(pages, message) : pages,
    );
  if (!message.threadId || message.alsoInChannel) {
    queryClient.setQueryData(messagesQuery(message.channelId).queryKey, (pages) =>
      pages ? newestFirst(pages, message) : pages,
    );
  }
}

export type StreamedMessage = {
  messageId: string;
  channelId: string;
  threadId: string | null;
  body: string;
  ui: unknown;
  streaming: boolean;
};

export function applyStream(queryClient: QueryClient, stream: StreamedMessage) {
  const patch = (item: Message): Message =>
    item.id === stream.messageId
      ? { ...item, body: stream.body, ui: stream.ui as Message['ui'], streaming: stream.streaming }
      : item;
  const patchPages = (pages: Pages | undefined) =>
    pages && { ...pages, pages: pages.pages.map((page) => page.map(patch)) };
  queryClient.setQueryData(
    messageQuery(stream.messageId).queryKey,
    (message) => message && patch(message),
  );
  if (stream.threadId) queryClient.setQueryData(repliesQuery(stream.threadId).queryKey, patchPages);
  queryClient.setQueryData(messagesQuery(stream.channelId).queryKey, patchPages);
}

export async function refreshMessage(queryClient: QueryClient, messageId: string) {
  storeMessage(queryClient, await client.messages.get({ messageId }));
}
