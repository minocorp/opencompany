import type { ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { formatClock, formatTime, formatTimestamp } from '@/shared/lib';
import type { Message } from '../api/messages.ts';

function Timestamp({
  value,
  className,
  children,
}: {
  value: Date;
  className: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={<time dateTime={value.toISOString()} className={className} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{formatTimestamp(value)}</TooltipContent>
    </Tooltip>
  );
}

export function MessageView({
  message,
  avatar,
  author,
  body,
  actions,
  footer,
  preface,
  compact = false,
  state = 'sent',
  audience = 'everyone',
}: {
  message: Pick<Message, 'createdAt' | 'editedAt' | 'deletedAt'>;
  avatar: ReactNode;
  author: ReactNode;
  body: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  preface?: ReactNode;
  compact?: boolean;
  state?: 'sent' | 'pending' | 'failed';
  audience?: 'everyone' | 'viewer';
}) {
  return (
    <div
      tabIndex={-1}
      className={cn(
        'group/message relative flex flex-wrap gap-x-3 px-4 outline-none hover:bg-muted/40 focus-within:bg-muted/40 has-data-popup-open:bg-muted/40',
        compact ? 'py-0.5' : 'pt-2 pb-0.5',
        state === 'pending' && 'opacity-60',
        audience === 'viewer' &&
          'mx-2 my-1 rounded-lg bg-muted/40 px-2 pb-1.5 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-muted-foreground/30 hover:bg-muted/60',
      )}
    >
      {preface && !compact && (
        <div className="basis-full truncate pb-0.5 pl-11 text-xs text-muted-foreground">
          {preface}
        </div>
      )}
      <div className="w-8 shrink-0">
        {compact ? (
          <Timestamp
            value={message.createdAt}
            className="invisible block text-right text-[0.6875rem] leading-5 whitespace-nowrap text-muted-foreground tabular-nums group-hover/message:visible group-focus-within/message:visible"
          >
            {formatClock(message.createdAt)}
          </Timestamp>
        ) : (
          avatar
        )}
      </div>
      <div className="min-w-0 flex-1">
        {!compact && (
          <div className="flex items-baseline gap-2">
            <span className="min-w-0 truncate text-sm font-semibold">{author}</span>
            <Timestamp
              value={message.createdAt}
              className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
            >
              {formatTime(message.createdAt)}
            </Timestamp>
          </div>
        )}
        {message.deletedAt ? (
          <p className="text-sm text-muted-foreground italic">This message was deleted.</p>
        ) : (
          body
        )}
        {message.editedAt && !message.deletedAt && (
          <Timestamp value={message.editedAt} className="text-xs text-muted-foreground">
            (edited)
          </Timestamp>
        )}
        {state === 'failed' && <p className="text-xs text-destructive">Not sent.</p>}
        {footer}
      </div>
      {actions && !message.deletedAt && (
        <div className="absolute -top-4 right-4 z-10 hidden items-center gap-0.5 rounded-lg border bg-popover p-0.5 shadow-sm group-focus-within/message:flex group-hover/message:flex has-data-popup-open:flex">
          {actions}
        </div>
      )}
    </div>
  );
}
