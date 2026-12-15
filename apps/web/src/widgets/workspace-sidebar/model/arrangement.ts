import type { Category, Channel } from '@/entities/channel';

export const uncategorized = 'uncategorized';

export type Arrangement = { categoryIds: string[]; channels: Record<string, string[]> };

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const byPlace = (a: Channel, b: Channel) =>
  (a.position === null ? 1 : 0) - (b.position === null ? 1 : 0) ||
  byKey(a.position ?? '', b.position ?? '') ||
  (a.name ?? '').localeCompare(b.name ?? '');

export function arrange(categories: Category[], rooms: Channel[]): Arrangement {
  const known = new Set(categories.map(({ id }) => id));
  const channels: Record<string, string[]> = { [uncategorized]: [] };
  for (const { id } of categories) channels[id] = [];
  for (const room of rooms.toSorted(byPlace)) {
    const key = room.categoryId && known.has(room.categoryId) ? room.categoryId : uncategorized;
    channels[key]!.push(room.id);
  }
  return { categoryIds: categories.map(({ id }) => id), channels };
}

export const containerOf = (arrangement: Arrangement, channelId: string) =>
  Object.keys(arrangement.channels).find((key) => arrangement.channels[key]!.includes(channelId));

export const byRecentActivity = (a: Channel, b: Channel) =>
  (b.lastMessageId ?? b.id).localeCompare(a.lastMessageId ?? a.id);

export const needsAttention = (channel: Channel) =>
  channel.mentionCount > 0 || (!channel.muted && channel.unreadCount > 0);
