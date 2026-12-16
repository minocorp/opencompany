import type { ReactNode } from 'react';
import type { Message } from '@/entities/message';

export type ActivityItem = { id: string; createdAt: Date; content: ReactNode; bare?: boolean };

export type Delivery = 'sent' | 'pending' | 'failed';

export type Row =
  | { kind: 'intro'; key: string }
  | { kind: 'day'; key: string; date: Date }
  | { kind: 'unread'; key: string }
  | { kind: 'activity'; key: string; content: ReactNode; bare: boolean }
  | { kind: 'message'; key: string; message: Message; compact: boolean; delivery: Delivery };

const groupWindow = 5 * 60 * 1000;

export function mergeOutgoing(
  loaded: Message[],
  outgoing: { message: Message; state: Exclude<Delivery, 'sent'> }[],
) {
  const known = new Set(loaded.map((message) => message.id));
  return [
    ...loaded.map((message) => ({ message, delivery: 'sent' as const })),
    ...outgoing
      .filter(({ message }) => !known.has(message.id))
      .map(({ message, state }) => ({ message, delivery: state })),
  ];
}

export function editLastOwn(
  messages: Message[],
  viewerId: string,
  setEditingId: (id: string) => void,
) {
  const last = messages.findLast((message) => message.authorId === viewerId && !message.deletedAt);
  if (!last) return false;
  setEditingId(last.id);
  return true;
}

const senderOf = (message: Message) =>
  message.authorId ??
  `${message.webhook?.id}:${message.webhook?.name}:${message.webhook?.avatarUrl}`;

export function buildRows(
  items: { message: Message; delivery: Delivery }[],
  intro: boolean,
  unread?: { after: string; viewerId: string | null },
  activity: ActivityItem[] = [],
): Row[] {
  const rows: Row[] = intro ? [{ kind: 'intro', key: 'intro' }] : [];
  let previous: Message | undefined;
  let marked = false;
  let day: string | undefined;
  let pending = 0;
  const addActivityBefore = (moment: Date | undefined) => {
    while (pending < activity.length && (!moment || activity[pending]!.createdAt <= moment)) {
      const item = activity[pending]!;
      rows.push({
        kind: 'activity',
        key: `activity-${item.id}`,
        content: item.content,
        bare: item.bare ?? false,
      });
      previous = undefined;
      pending += 1;
    }
  };
  for (const { message, delivery } of items) {
    addActivityBefore(message.createdAt);
    const firstUnread =
      unread &&
      !marked &&
      delivery === 'sent' &&
      message.id > unread.after &&
      message.authorId !== unread.viewerId;
    const sameDay = day === message.createdAt.toDateString();
    if (!sameDay) {
      day = message.createdAt.toDateString();
      rows.push({ kind: 'day', key: `day-${day}`, date: message.createdAt });
    }
    if (firstUnread) {
      rows.push({ kind: 'unread', key: 'unread' });
      marked = true;
    }
    const compact =
      !firstUnread &&
      previous !== undefined &&
      sameDay &&
      senderOf(previous) === senderOf(message) &&
      !message.toolUse &&
      !previous.deletedAt &&
      message.createdAt.getTime() - previous.createdAt.getTime() < groupWindow;
    rows.push({ kind: 'message', key: message.id, message, compact, delivery });
    previous = message;
  }
  addActivityBefore(undefined);
  return rows;
}
