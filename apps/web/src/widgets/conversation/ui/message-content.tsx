import { Spinner } from '@opencompany/ui/components/spinner';
import { unknownBot } from '@/entities/member';
import { MessageAttachments, type Message } from '@/entities/message';
import { CallCard } from '@/features/call';
import { AppFrame, BotUi, isRenderable } from '@/features/bot-ui';
import { useBotMarkdown } from '@/features/rich-text';
import type { RowContext } from './message-row.tsx';

function Content({ message, context }: { message: Message; context: RowContext }) {
  const markdown = useBotMarkdown(context.workspace, context.viewerId);
  if (message.call)
    return (
      <CallCard
        call={message.call}
        channelId={message.channelId}
        starterId={message.authorId}
        viewerId={context.viewerId}
        members={context.members}
        direct={context.direct}
      />
    );
  if (message.ui && message.authorId && isRenderable(message.ui))
    return (
      <BotUi
        ui={message.ui}
        botId={message.authorId}
        workspaceId={context.workspace.id}
        source={{ messageId: message.id }}
        markdown={markdown}
      />
    );
  return message.body && markdown(message.body);
}

export function MessageContent({ message, context }: { message: Message; context: RowContext }) {
  return (
    <>
      <Content message={message} context={context} />
      {message.app && message.authorId && (
        <AppFrame
          botId={message.authorId}
          resourceUri={message.app.resourceUri}
          source={{ messageId: message.id }}
          toolInput={message.app.toolInput}
          toolResult={message.app.toolResult}
          title={`App from ${context.members.get(message.authorId)?.name ?? unknownBot}`}
        />
      )}
      {message.streaming && (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Spinner />
          Writing…
        </span>
      )}
      {message.interrupted && (
        <span className="text-xs text-muted-foreground">Stopped before finishing</span>
      )}
      <MessageAttachments attachments={message.attachments} />
    </>
  );
}
