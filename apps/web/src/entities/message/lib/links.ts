import type { Message } from '../api/messages.ts';

export const messageLink = (
  workspaceSlug: string,
  message: Pick<Message, 'id' | 'channelId' | 'threadId'>,
) =>
  `${location.origin}/${workspaceSlug}/c/${message.channelId}?thread=${message.threadId ?? message.id}`;
