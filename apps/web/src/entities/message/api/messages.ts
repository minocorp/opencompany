import { orpc, type Outputs } from '@/shared/api';

export type Message = Outputs['messages']['get'];
export type Attachment = Message['attachments'][number];

const pageSize = 50;

export const messagesQuery = (channelId: string) =>
  orpc.messages.list.infiniteOptions({
    input: (before: string | undefined) => ({ channelId, before, limit: pageSize }),
    initialPageParam: undefined,
    getNextPageParam: (page) => (page.length === pageSize ? page.at(-1)!.id : undefined),
  });

export const repliesQuery = (threadId: string) =>
  orpc.messages.replies.infiniteOptions({
    input: (after: string | undefined) => ({ messageId: threadId, after, limit: 100 }),
    initialPageParam: undefined,
    getNextPageParam: (page) => (page.length === 100 ? page.at(-1)!.id : undefined),
  });

export const messageQuery = (messageId: string) =>
  orpc.messages.get.queryOptions({ input: { messageId } });
