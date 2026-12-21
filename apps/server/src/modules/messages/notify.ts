import type { z } from 'zod';
import type { EventLog } from '../../events/log.ts';
import type { Services } from '../../services.ts';

type Change = { field: string; from: z.core.util.JSONType; to: z.core.util.JSONType };

export function notifyMessage(
  services: Pick<Services, 'push' | 'announce' | 'inbox'>,
  messageId: string,
) {
  void services.announce.message(messageId);
  void services.inbox.message(messageId).then(() => services.push.notifyMessage(messageId));
}

export async function announceUpdate(
  events: EventLog,
  actorId: string | null,
  message: { id: string; channelId: string; workspaceId: string },
  changes?: Change[],
) {
  await events.write(actorId, async (_tx, emit) =>
    emit(
      message.workspaceId,
      { type: 'message.updated', data: { messageId: message.id, ...(changes && { changes }) } },
      { channelId: message.channelId },
    ),
  );
}
