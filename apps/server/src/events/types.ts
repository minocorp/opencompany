import { z } from 'zod';

export const EventPayload = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('workspace.created'),
    data: z.object({ name: z.string(), slug: z.string() }),
  }),
  z.object({
    type: z.literal('bot.created'),
    data: z.object({ botId: z.uuid(), name: z.string() }),
  }),
  z.object({ type: z.literal('bot.deleted'), data: z.object({ botId: z.uuid() }) }),
]);

export type EventPayload = z.infer<typeof EventPayload>;

export const Event = z
  .object({ seq: z.number().int().positive(), actorId: z.uuid().nullable(), createdAt: z.date() })
  .and(EventPayload);

export type Event = z.infer<typeof Event>;
