import {
  MessageSquareIcon,
  MoreHorizontalIcon,
  PencilIcon,
  RotateCwIcon,
  SmilePlusIcon,
  Trash2Icon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import type { Message } from '@/entities/message';
import { useShiftHeld } from '@/shared/lib';
import { DropdownMenuActions, EmojiPopover, type MenuAction } from '@/shared/ui';
import type { RowContext } from './message-row.tsx';

function ToolbarButton({
  label,
  onClick,
  destructive = false,
  children,
}: {
  label: string;
  onClick?: () => void;
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={label}
            className={cn(
              destructive && 'text-destructive hover:bg-destructive/10 hover:text-destructive',
            )}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function IconAction({
  label,
  icon: Icon,
  onClick,
  destructive,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <ToolbarButton label={label} onClick={onClick} destructive={destructive ?? false}>
      <Icon />
    </ToolbarButton>
  );
}

export function MessageToolbar({
  message,
  failed,
  context,
  frequent,
  canReact,
  react,
  actions,
  canReply,
  canEdit,
  canDelete,
  deleteNow,
}: {
  message: Message;
  failed: boolean;
  context: RowContext;
  frequent: string[];
  canReact: boolean;
  react: (emoji: string) => void;
  actions: MenuAction[];
  canReply: boolean;
  canEdit: boolean;
  canDelete: boolean;
  deleteNow: () => void;
}) {
  const shiftHeld = useShiftHeld();

  if (failed)
    return (
      <>
        <IconAction label="Retry" icon={RotateCwIcon} onClick={() => context.retry(message)} />
        <IconAction
          label="Discard"
          icon={XIcon}
          destructive
          onClick={() => context.discard(message)}
        />
      </>
    );

  return (
    <>
      {canReact && (
        <>
          {frequent.map((emoji) => (
            <ToolbarButton key={emoji} label={`React with ${emoji}`} onClick={() => react(emoji)}>
              <span className="text-base leading-none">{emoji}</span>
            </ToolbarButton>
          ))}
          <EmojiPopover
            onPick={react}
            trigger={
              <Button size="icon-sm" variant="ghost" aria-label="Add reaction">
                <SmilePlusIcon />
              </Button>
            }
          />
        </>
      )}
      {canReply && (
        <IconAction
          label="Reply in thread"
          icon={MessageSquareIcon}
          onClick={() => context.openThread!(message)}
        />
      )}
      {canEdit && (
        <IconAction
          label="Edit message"
          icon={PencilIcon}
          onClick={() => context.setEditingId(message.id)}
        />
      )}
      {shiftHeld && canDelete ? (
        <IconAction label="Delete message" icon={Trash2Icon} destructive onClick={deleteNow} />
      ) : (
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger
              render={
                <DropdownMenuTrigger
                  render={<Button size="icon-sm" variant="ghost" aria-label="More options" />}
                />
              }
            >
              <MoreHorizontalIcon />
            </TooltipTrigger>
            <TooltipContent>More options</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuActions actions={actions} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}
