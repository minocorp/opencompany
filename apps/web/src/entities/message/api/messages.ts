import { orpc, type Outputs } from '@/shared/api';
import { nextCursor, pageSizes } from '../lib/pages.ts';

export type Message = Outputs['messages']['get'];
export type Attachment = Message['attachments'][number];

export const messagesQuery = (channelId: string) =>
  orpc.messages.list.infiniteOptions({
    input: (before: string | undefined) => ({ channelId, before, limit: pageSizes.channel }),
    initialPageParam: undefined,
    getNextPageParam: (page) => nextCursor(page, pageSizes.channel),
  });

export const repliesQuery = (threadId: string) =>
  orpc.messages.replies.infiniteOptions({
    input: (after: string | undefined) => ({ messageId: threadId, after, limit: pageSizes.thread }),
    initialPageParam: undefined,
    getNextPageParam: (page) => nextCursor(page, pageSizes.thread),
  });

export const messageQuery = (messageId: string) =>
  orpc.messages.get.queryOptions({ input: { messageId } });
