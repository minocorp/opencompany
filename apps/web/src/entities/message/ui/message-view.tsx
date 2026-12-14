import type { ReactNode } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import { formatTime } from '@/shared/lib';
import type { Message } from '../api/messages.ts';

export function MessageView({
  message,
  avatar,
  author,
  body,
  actions,
  footer,
  compact = false,
  state = 'sent',
}: {
  message: Pick<Message, 'createdAt' | 'editedAt' | 'deletedAt'>;
  avatar: ReactNode;
  author: ReactNode;
  body: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  compact?: boolean;
  state?: 'sent' | 'pending' | 'failed';
}) {
  const time = (
    <time dateTime={message.createdAt.toISOString()} className="text-xs text-muted-foreground">
      {formatTime(message.createdAt)}
    </time>
  );
  return (
    <div
      tabIndex={-1}
      className={cn(
        'group/message relative flex gap-3 px-4 outline-none hover:bg-muted/40 focus-within:bg-muted/40',
        compact ? 'py-0.5' : 'pt-2 pb-0.5',
        state === 'pending' && 'opacity-60',
      )}
    >
      <div className="w-8 shrink-0">
        {compact ? (
          <span className="invisible block pt-0.5 text-right text-[0.625rem] group-hover/message:visible">
            {formatTime(message.createdAt)}
          </span>
        ) : (
          avatar
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!compact && (
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold">{author}</span>
            {time}
          </div>
        )}
        {message.deletedAt ? (
          <p className="text-sm text-muted-foreground italic">This message was deleted.</p>
        ) : (
          body
        )}
        {message.editedAt && !message.deletedAt && (
          <span className="text-xs text-muted-foreground">(edited)</span>
        )}
        {state === 'failed' && <p className="text-xs text-destructive">Not sent.</p>}
        {footer}
      </div>
      {actions && !message.deletedAt && (
        <div className="absolute -top-3 right-4 hidden rounded-md border bg-background shadow-sm group-focus-within/message:flex group-hover/message:flex has-data-popup-open:flex">
          {actions}
        </div>
      )}
    </div>
  );
}
