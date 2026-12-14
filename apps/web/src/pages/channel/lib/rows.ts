import type { Message } from '@/entities/message';

export type Delivery = 'sent' | 'pending' | 'failed';

export type Row =
  | { kind: 'intro'; key: string }
  | { kind: 'day'; key: string; date: Date }
  | { kind: 'message'; key: string; message: Message; compact: boolean; delivery: Delivery };

const groupWindow = 5 * 60 * 1000;

export function buildRows(
  items: { message: Message; delivery: Delivery }[],
  intro: boolean,
): Row[] {
  const rows: Row[] = intro ? [{ kind: 'intro', key: 'intro' }] : [];
  let previous: Message | undefined;
  for (const { message, delivery } of items) {
    const sameDay = previous?.createdAt.toDateString() === message.createdAt.toDateString();
    if (!sameDay) {
      rows.push({
        kind: 'day',
        key: `day-${message.createdAt.toDateString()}`,
        date: message.createdAt,
      });
    }
    const compact =
      sameDay &&
      previous!.authorId === message.authorId &&
      !previous!.deletedAt &&
      message.createdAt.getTime() - previous!.createdAt.getTime() < groupWindow;
    rows.push({ kind: 'message', key: message.id, message, compact, delivery });
    previous = message;
  }
  return rows;
}
