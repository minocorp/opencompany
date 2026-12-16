import type { Outputs } from './client.ts';

export type Message = Outputs['messages']['get'];

export type Issue = Outputs['issues']['get'];

export type Run = Outputs['runs']['get'];

export type Person = { id: string; name: string; kind: 'human' | 'bot' | (string & {}) };

type ChannelSummary = { id: string; name: string | null; kind: string; workspaceId: string };

export type MessageReason = 'mention' | 'direct' | 'thread' | 'assigned_issue' | 'follower';

export type Change = { field: string; from: unknown; to: unknown };

type Shapes = {
  'message.created': { message: Message; channel: ChannelSummary; reasons?: MessageReason[] };
  'message.updated': { message: Message; channel: ChannelSummary; changes?: Change[] };
  'message.deleted': { messageId: string };
  'reaction.added': {
    messageId: string;
    emoji: string;
    userId: string;
    message: Message;
    channel: ChannelSummary;
  };
  'reaction.removed': {
    messageId: string;
    emoji: string;
    userId: string;
    message: Message;
    channel: ChannelSummary;
  };
  'issue.assigned': { issue: Issue };
  'issue.unassigned': { issue: Issue };
  'issue.created': { issue: Issue };
  'issue.updated': { issue: Issue; fields: string[]; changes?: Change[] };
  'issue.deleted': { issueId: string };
  'document.mentioned': {
    document: { id: string; title: string; channelId: string; workspaceId: string };
    excerpt: string;
  };
  'channel.bot_added': { channel: ChannelSummary };
  'channel.bot_removed': { channel: ChannelSummary };
  'run.cancelled': { run: Pick<Run, 'id' | 'title' | 'channelId' | 'threadId' | 'status'> };
  'run.wait_expired': { run: Pick<Run, 'id' | 'title' | 'channelId' | 'threadId' | 'status'> };
  'call.ended': {
    call: Omit<Outputs['calls']['get'], 'participants' | 'bots' | 'transcribing'>;
    transcribed: boolean;
  };
  'schedule.fired': {
    scheduleId: string;
    name: string;
    payload: Record<string, unknown>;
    scheduledFor: string;
  };
};

export type KnownType = keyof Shapes;

type Envelope = {
  id: string;
  seq: number | null;
  createdAt: string;
  actor: Person | null;
  run: { id: string } | null;
};

export type Event =
  | { [Type in KnownType]: Envelope & { type: Type; data: Shapes[Type] } }[KnownType]
  | (Envelope & { type: 'unknown'; rawType: string; data: unknown });

const known = new Set<string>(
  Object.keys({
    'message.created': true,
    'message.updated': true,
    'message.deleted': true,
    'reaction.added': true,
    'reaction.removed': true,
    'issue.assigned': true,
    'issue.unassigned': true,
    'issue.created': true,
    'issue.updated': true,
    'issue.deleted': true,
    'document.mentioned': true,
    'channel.bot_added': true,
    'channel.bot_removed': true,
    'run.cancelled': true,
    'run.wait_expired': true,
    'call.ended': true,
    'schedule.fired': true,
  } satisfies Record<KnownType, true>),
);

export function toEvent(frame: Envelope & { type: string; data: unknown }): Event {
  if (known.has(frame.type)) return frame as Event;
  const { type, ...rest } = frame;
  return { ...rest, type: 'unknown', rawType: type };
}
