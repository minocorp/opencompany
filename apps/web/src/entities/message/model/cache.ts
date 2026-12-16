import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { client } from '@/shared/api';
import { messageQuery, messagesQuery, repliesQuery, type Message } from '../api/messages.ts';
import { pageSizes, placeInPages, type PageOrder } from '../lib/pages.ts';

type Pages = InfiniteData<Message[], string | undefined>;

function place(data: Pages, message: Message, order: PageOrder, size: number): Pages {
  const pages = placeInPages(data.pages, message, order, size);
  return pages === data.pages ? data : { ...data, pages };
}

export function storeMessage(queryClient: QueryClient, message: Message) {
  queryClient.setQueryData(messageQuery(message.id).queryKey, message);
  if (message.threadId)
    queryClient.setQueryData(repliesQuery(message.threadId).queryKey, (data) =>
      data ? place(data, message, 'oldest-first', pageSizes.thread) : data,
    );
  if (!message.threadId || message.alsoInChannel) {
    queryClient.setQueryData(messagesQuery(message.channelId).queryKey, (data) =>
      data ? place(data, message, 'newest-first', pageSizes.channel) : data,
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

const isLoaded = (queryClient: QueryClient, channelId: string, messageId: string) =>
  queryClient.getQueryData(messageQuery(messageId).queryKey) !== undefined ||
  Boolean(
    queryClient
      .getQueryData(messagesQuery(channelId).queryKey)
      ?.pages.some((page) => page.some(({ id }) => id === messageId)),
  );

export async function refreshThread(queryClient: QueryClient, reply: Message) {
  if (!reply.threadId || !isLoaded(queryClient, reply.channelId, reply.threadId)) return;
  const root = await client.messages.get({ messageId: reply.threadId }).catch(() => null);
  if (root) storeMessage(queryClient, root);
}
