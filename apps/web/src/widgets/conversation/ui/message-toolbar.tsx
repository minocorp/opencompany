import {
  MessageSquareIcon,
  PencilIcon,
  RotateCwIcon,
  SmilePlusIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { IconButton } from '@opencompany/ui/components/icon-button';
import type { Message } from '@/entities/message';
import { useShiftHeld } from '@/shared/lib';
import { ActionsMenu, EmojiPopover, type MenuAction } from '@/shared/ui';
import type { RowContext } from './message-row.tsx';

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
        <IconButton label="Retry" onClick={() => context.retry(message)}>
          <RotateCwIcon />
        </IconButton>
        <IconButton
          label="Discard"
          variant="ghost-destructive"
          onClick={() => context.discard(message)}
        >
          <XIcon />
        </IconButton>
      </>
    );

  return (
    <>
      {canReact && (
        <>
          {frequent.map((emoji) => (
            <IconButton key={emoji} label={`React with ${emoji}`} onClick={() => react(emoji)}>
              <span className="text-base leading-none">{emoji}</span>
            </IconButton>
          ))}
          <EmojiPopover
            onPick={react}
            trigger={
              <IconButton label="Add reaction">
                <SmilePlusIcon />
              </IconButton>
            }
          />
        </>
      )}
      {canReply && (
        <IconButton label="Reply in thread" onClick={() => context.openThread!(message)}>
          <MessageSquareIcon />
        </IconButton>
      )}
      {canEdit && (
        <IconButton label="Edit message" onClick={() => context.setEditingId(message.id)}>
          <PencilIcon />
        </IconButton>
      )}
      {shiftHeld && canDelete ? (
        <IconButton label="Delete message" variant="ghost-destructive" onClick={deleteNow}>
          <Trash2Icon />
        </IconButton>
      ) : (
        <ActionsMenu label="More options" tooltip actions={actions} />
      )}
    </>
  );
}
