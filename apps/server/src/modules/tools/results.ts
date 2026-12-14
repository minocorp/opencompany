import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { Ui } from '@opencompany/protocol/catalog';
import { messages, type botCalls } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { EventLog } from '../../events/log.ts';
import type { Logger } from '../../lib/logger.ts';
import { sendEphemeral } from '../ephemerals/router.ts';
import { requireChannel } from '../channels/access.ts';
import { checkUi } from '../messages/bot-content.ts';

const Content = z.object({ body: z.string().trim().min(1).max(40_000), ui: Ui.optional() });

const ResultOptions = z.object({
  update: Content.partial({ body: true }).optional(),
  ephemeral: Content.optional(),
  form: z.object({ title: z.string().min(1).max(200), ui: Ui }).optional(),
  errors: z.record(z.string(), z.string().max(500)).optional(),
});

export const ToolResult = z.looseObject({
  content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })).default([]),
  structuredContent: z.record(z.string(), z.json()).optional(),
  isError: z.boolean().optional(),
  _meta: z.looseObject({ opencompany: ResultOptions.optional() }).optional(),
});

export type ToolResult = z.infer<typeof ToolResult>;

const textOf = (result: ToolResult) =>
  result.content
    .flatMap((part) => (part.type === 'text' && part.text ? [part.text] : []))
    .join('\n')
    .trim();

const privateByDefault = new Set(['slash', 'message_action', 'issue_action']);

export function createResultHandler(db: Database, events: EventLog, logger: Logger) {
  async function update(
    call: typeof botCalls.$inferSelect,
    content: { body?: string | undefined; ui?: Ui | undefined },
  ) {
    const messageId = call.context.messageId;
    if (typeof messageId !== 'string') return;
    const [message] = await db
      .select({ channelId: messages.channelId, body: messages.body })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.authorId, call.botId)));
    if (!message) return;
    const ui = content.ui && (await checkUi(db, { id: call.botId, kind: 'bot' }, content.ui));
    const channel = await requireChannel(db, message.channelId, call.botId);
    await events.write(call.botId, async (tx, emit) => {
      await tx
        .update(messages)
        .set({
          ...(content.body !== undefined && { body: content.body }),
          ...(ui && { ui }),
          editedAt: new Date(),
        })
        .where(eq(messages.id, messageId));
      emit(
        channel.workspaceId,
        {
          type: 'message.updated',
          data: {
            messageId,
            changes:
              content.body !== undefined
                ? [{ field: 'body', from: message.body, to: content.body }]
                : [],
          },
        },
        { channelId: channel.id },
      );
    });
  }

  async function whisper(
    call: typeof botCalls.$inferSelect,
    content: { body: string; ui?: Ui | undefined },
  ) {
    const { channelId, threadId } = call.context;
    if (typeof channelId !== 'string' || !call.userId) return;
    await sendEphemeral(
      { events },
      {
        workspaceId: call.workspaceId,
        channelId,
        threadId: typeof threadId === 'string' ? threadId : null,
        recipientId: call.userId,
        authorId: call.botId,
        body: content.body,
        ui: content.ui ? await checkUi(db, { id: call.botId, kind: 'bot' }, content.ui) : null,
        callId: call.id,
      },
    );
  }

  return async function handleResult(call: typeof botCalls.$inferSelect) {
    if (call.status !== 'completed' || !call.result) return;
    const parsed = ToolResult.safeParse(call.result);
    if (!parsed.success) {
      logger.warn(
        { callId: call.id, issues: parsed.error.issues },
        'bot returned a malformed tool result',
      );
      return;
    }
    const result = parsed.data;
    const options = result._meta?.opencompany;
    const text = textOf(result);
    try {
      if (options?.update) await update(call, options.update);
      if (options?.ephemeral) await whisper(call, options.ephemeral);
      else if (!options && text && (result.isError || privateByDefault.has(call.surface ?? '')))
        await whisper(call, { body: text });
    } catch (error) {
      logger.error({ err: error, callId: call.id }, 'failed to apply a tool result');
    }
  };
}
