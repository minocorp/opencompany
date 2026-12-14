import { createClient, type Client, type ClientOptions } from './client.ts';
import { toEvent, type Event, type Person } from './events.ts';
import {
  failure,
  toResult,
  type CallData,
  type ToolCall,
  type ToolResult,
  type Tools,
} from './tools.ts';

export type EventContext = {
  signal: AbortSignal;
  run: { id: string } | null;
  idempotencyKey(label: string): string;
};

export type EventHandler = (event: Event, context: EventContext) => Promise<void> | void;

export type CallInvitation = {
  callId: string;
  workspaceId: string;
  channelId: string | null;
  title: string | null;
  invitedBy: Person;
};

export type InvitationHandler = (invitation: CallInvitation) => Promise<boolean> | boolean;

export type Handlers = { tools?: Tools; handle?: EventHandler; invited?: InvitationHandler };

export type EventFrame = {
  id: string;
  seq: number | null;
  type: string;
  createdAt: string;
  actor: Event['actor'];
  run: { id: string } | null;
  data: unknown;
};

export type CallFrame = {
  id: string;
  type: string;
  expiresAt: string;
  run: { id: string } | null;
  data: unknown;
};

export async function runEvent(handlers: Handlers, frame: EventFrame, signal: AbortSignal) {
  if (!handlers.handle) return;
  await handlers.handle(toEvent(frame), {
    signal,
    run: frame.run,
    idempotencyKey: (label) => `${frame.id}:${label}`,
  });
}

export type CallOutcome =
  | { deferred: true; done: Promise<ToolResult> }
  | { deferred: false; result: ToolResult | { accepted: boolean } };

async function answerInvitation(handlers: Handlers, frame: CallFrame): Promise<CallOutcome> {
  const accepted = handlers.invited
    ? await Promise.resolve()
        .then(() => handlers.invited!(frame.data as CallInvitation))
        .catch(() => false)
    : false;
  return { deferred: false, result: { accepted: accepted === true } };
}

export function runCall(
  handlers: Handlers,
  frame: CallFrame,
  connection: ClientOptions,
  signal: AbortSignal,
): Promise<CallOutcome> {
  if (frame.type === 'call.invited') return answerInvitation(handlers, frame);
  const data = frame.data as CallData;
  const given = data.context ?? {};
  const userToken = given.userToken ?? null;
  const context = {
    channelId: given.channelId,
    threadId: given.threadId,
    messageId: given.messageId,
    issueId: given.issueId,
    elementId: given.elementId,
    formId: given.formId,
    callId: given.callId,
    home: given.home,
  };
  return new Promise((resolve) => {
    let deferred = false;
    let markDeferred: () => void = () => {};
    const deferral = new Promise<void>((done) => (markDeferred = done));
    const call: ToolCall = {
      id: frame.id,
      tool: data.tool ?? frame.type,
      surface: data.surface ?? 'slash',
      arguments: data.arguments ?? {},
      context,
      user: given.user ?? null,
      run: frame.run,
      expiresAt: new Date(frame.expiresAt),
      signal,
      client: userToken ? createClient({ ...connection, token: userToken }) : null,
      async defer() {
        if (deferred) return;
        deferred = true;
        markDeferred();
      },
    };
    const handler = handlers.tools?.[call.tool];
    const done: Promise<ToolResult> = handler
      ? Promise.resolve()
          .then(() => handler(call))
          .then(toResult, failure)
      : Promise.resolve(failure(new Error(`This bot has no tool named ${call.tool}`)));
    void deferral.then(() => resolve({ deferred: true, done }));
    void done.then((result) => {
      if (!deferred) resolve({ deferred: false, result });
    });
  });
}

export async function answerDeferred(client: Client, callId: string, done: Promise<ToolResult>) {
  const result = await done;
  await client.tools.respond({ callId, result: result as Record<string, never> });
}
