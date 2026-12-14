import { SmilePlusIcon } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import type { Message } from '@/entities/message';
import { reactedBy } from '../model/reactions.ts';
import { EmojiPopover } from './emoji-popover.tsx';

export function ReactionBar({
  message,
  viewerId,
  nameOf,
  canReact,
  onToggle,
}: {
  message: Message;
  viewerId: string;
  nameOf: (userId: string) => string;
  canReact: boolean;
  onToggle: (message: Message, emoji: string) => void;
}) {
  if (message.reactions.length === 0 || message.deletedAt) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {message.reactions.map((reaction) => {
        const mine = reactedBy(message, reaction.emoji, viewerId);
        const names = reaction.userIds.map((id) => (id === viewerId ? 'You' : nameOf(id)));
        return (
          <Tooltip key={reaction.emoji}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-pressed={mine}
                  aria-label={`${reaction.emoji} ${reaction.userIds.length}`}
                  disabled={!canReact}
                  onClick={() => onToggle(message, reaction.emoji)}
                  className={cn(
                    'flex h-6 items-center gap-1 rounded-full border px-2 text-xs tabular-nums transition-colors enabled:hover:border-foreground/30',
                    mine && 'border-primary/40 bg-primary/10 text-primary',
                  )}
                />
              }
            >
              <span className="text-sm leading-none">{reaction.emoji}</span>
              {reaction.userIds.length}
            </TooltipTrigger>
            <TooltipContent>{names.join(', ')}</TooltipContent>
          </Tooltip>
        );
      })}
      {canReact && (
        <EmojiPopover
          onPick={(emoji) => onToggle(message, emoji)}
          trigger={
            <button
              type="button"
              aria-label="Add reaction"
              className="flex h-6 items-center rounded-full border px-1.5 text-muted-foreground hover:text-foreground"
            >
              <SmilePlusIcon className="size-3.5" />
            </button>
          }
        />
      )}
    </div>
  );
}
