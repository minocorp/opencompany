import { z } from 'zod';
import { Message } from '../modules/messages/model.ts';
import { Role } from '../modules/workspaces/access.ts';

const ChannelMember = z.object({ channelId: z.uuid(), userId: z.uuid() });
const MessageRef = z.object({ messageId: z.uuid() });
const EphemeralRef = z.object({ ephemeralId: z.uuid(), channelId: z.uuid() });
const HydratedMessage = z.object({ message: Message });
const Reaction = { emoji: z.string(), userId: z.uuid() };
const CallRef = z.object({ callId: z.uuid() });
const CallLinkRef = z.object({ linkId: z.uuid() });
const Changes = z.array(z.object({ field: z.string(), from: z.json(), to: z.json() })).optional();

const workspaceEvents = [
  z.object({
    type: z.literal('workspace.created'),
    data: z.object({ name: z.string(), slug: z.string() }),
  }),
  z.object({ type: z.literal('workspace.updated'), data: z.object({ workspaceId: z.uuid() }) }),
  z.object({
    type: z.literal('bot.created'),
    data: z.object({ botId: z.uuid(), name: z.string() }),
  }),
  z.object({ type: z.literal('bot.deleted'), data: z.object({ botId: z.uuid() }) }),
  z.object({ type: z.literal('bot.updated'), data: z.object({ botId: z.uuid() }) }),
  z.object({ type: z.literal('run.updated'), data: z.object({ runId: z.uuid() }) }),
  z.object({
    type: z.literal('member.joined'),
    data: z.object({ userId: z.uuid(), role: z.enum(['admin', 'member']), invitationId: z.uuid() }),
  }),
  z.object({
    type: z.literal('member.role_changed'),
    data: z.object({ userId: z.uuid(), from: Role, to: Role }),
  }),
  z.object({ type: z.literal('member.removed'), data: z.object({ userId: z.uuid() }) }),
  z.object({ type: z.literal('member.updated'), data: z.object({ userId: z.uuid() }) }),
  z.object({
    type: z.literal('channel.created'),
    data: z.object({
      channelId: z.uuid(),
      kind: z.enum(['public', 'private', 'direct']),
      name: z.string().nullable(),
    }),
  }),
  z.object({ type: z.literal('channel.archived'), data: z.object({ channelId: z.uuid() }) }),
  z.object({ type: z.literal('channel.updated'), data: z.object({ channelId: z.uuid() }) }),
  z.object({ type: z.literal('channel.member_joined'), data: ChannelMember }),
  z.object({ type: z.literal('channel.member_left'), data: ChannelMember }),
  z.object({
    type: z.literal('channel.read'),
    data: z.object({ channelId: z.uuid(), messageId: z.uuid() }),
  }),
  z.object({
    type: z.literal('channel.unread'),
    data: z.object({ channelId: z.uuid(), messageId: z.uuid() }),
  }),
  z.object({
    type: z.literal('command.invoked'),
    data: z.object({
      invocation: z.object({
        id: z.uuid(),
        botId: z.uuid(),
        userId: z.uuid(),
        channelId: z.uuid(),
        threadId: z.uuid().nullable(),
        name: z.string(),
        arguments: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
      }),
    }),
  }),
  z.object({ type: z.literal('ephemeral.created'), data: EphemeralRef }),
  z.object({ type: z.literal('ephemeral.deleted'), data: EphemeralRef }),
  z.object({
    type: z.literal('notification.created'),
    data: z.object({ notificationId: z.uuid() }),
  }),
  z.object({
    type: z.literal('notification.read'),
    data: z.object({ notificationIds: z.array(z.uuid()) }),
  }),
  z.object({ type: z.literal('category.changed'), data: z.object({ categoryId: z.uuid() }) }),
  z.object({ type: z.literal('favorite.changed'), data: z.object({ favoriteId: z.uuid() }) }),
  z.object({ type: z.literal('mention.read'), data: z.object({ messageIds: z.array(z.uuid()) }) }),
  z.object({
    type: z.literal('team.created'),
    data: z.object({ teamId: z.uuid(), name: z.string(), key: z.string() }),
  }),
  z.object({ type: z.literal('team.updated'), data: z.object({ teamId: z.uuid() }) }),
  z.object({ type: z.literal('cycle.changed'), data: z.object({ teamId: z.uuid() }) }),
  z.object({ type: z.literal('call.started'), data: CallRef }),
  z.object({ type: z.literal('call.updated'), data: CallRef }),
  z.object({ type: z.literal('call.ended'), data: CallRef }),
  z.object({
    type: z.literal('call.declined'),
    data: z.object({ callId: z.uuid(), userId: z.uuid() }),
  }),
  z.object({
    type: z.literal('call.knocked'),
    data: z.object({ linkId: z.uuid(), requestId: z.uuid() }),
  }),
  z.object({ type: z.literal('call_link.created'), data: CallLinkRef }),
  z.object({ type: z.literal('call_link.updated'), data: CallLinkRef }),
  z.object({ type: z.literal('call_link.deleted'), data: CallLinkRef }),
  z.object({ type: z.literal('project.created'), data: z.object({ projectId: z.uuid() }) }),
  z.object({
    type: z.literal('project.updated'),
    data: z.object({ projectId: z.uuid(), changes: Changes }),
  }),
  z.object({ type: z.literal('project.deleted'), data: z.object({ projectId: z.uuid() }) }),
  z.object({
    type: z.literal('project_update.created'),
    data: z.object({ projectId: z.uuid(), updateId: z.uuid() }),
  }),
  z.object({
    type: z.literal('project_update.deleted'),
    data: z.object({ projectId: z.uuid(), updateId: z.uuid() }),
  }),
  z.object({ type: z.literal('label.created'), data: z.object({ labelId: z.uuid() }) }),
  z.object({ type: z.literal('label.deleted'), data: z.object({ labelId: z.uuid() }) }),
  z.object({ type: z.literal('document.created'), data: z.object({ documentId: z.uuid() }) }),
  z.object({
    type: z.literal('document.updated'),
    data: z.object({ documentId: z.uuid(), fields: z.array(z.string()) }),
  }),
  z.object({
    type: z.literal('document.deleted'),
    data: z.object({ documentIds: z.array(z.uuid()) }),
  }),
  z.object({
    type: z.literal('issue.created'),
    data: z.object({ issueId: z.uuid(), identifier: z.string() }),
  }),
  z.object({
    type: z.literal('issue.updated'),
    data: z.object({
      issueId: z.uuid(),
      identifier: z.string(),
      fields: z.array(z.string()),
      changes: Changes,
    }),
  }),
  z.object({
    type: z.literal('issue.deleted'),
    data: z.object({ issueId: z.uuid(), identifier: z.string() }),
  }),
] as const;

export const EventPayload = z.discriminatedUnion('type', [
  ...workspaceEvents,
  z.object({ type: z.literal('message.created'), data: MessageRef }),
  z.object({ type: z.literal('message.updated'), data: MessageRef.extend({ changes: Changes }) }),
  z.object({ type: z.literal('message.deleted'), data: MessageRef }),
  z.object({ type: z.literal('reaction.added'), data: MessageRef.extend(Reaction) }),
  z.object({ type: z.literal('reaction.removed'), data: MessageRef.extend(Reaction) }),
]);

export type EventPayload = z.infer<typeof EventPayload>;

export const Event = z
  .object({ seq: z.number().int().positive(), actorId: z.uuid().nullable(), createdAt: z.date() })
  .and(
    z.discriminatedUnion('type', [
      ...workspaceEvents,
      z.object({ type: z.literal('message.created'), data: HydratedMessage }),
      z.object({
        type: z.literal('message.updated'),
        data: HydratedMessage.extend({ changes: Changes }),
      }),
      z.object({ type: z.literal('message.deleted'), data: HydratedMessage }),
      z.object({ type: z.literal('reaction.added'), data: HydratedMessage.extend(Reaction) }),
      z.object({ type: z.literal('reaction.removed'), data: HydratedMessage.extend(Reaction) }),
    ]),
  );

export type Event = z.infer<typeof Event>;
