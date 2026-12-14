import type { Message } from '../api/messages.ts';

type Target = Pick<Message, 'id' | 'channelId' | 'threadId'>;

export const messageSearch = (message: Target) =>
  message.threadId ? { thread: message.threadId, message: message.id } : { message: message.id };

export const messageLink = (workspaceSlug: string, message: Target) =>
  `${location.origin}/${workspaceSlug}/c/${message.channelId}?${new URLSearchParams(messageSearch(message)).toString()}`;
