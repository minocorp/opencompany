import {
  CaptionsIcon,
  EarIcon,
  EyeIcon,
  FileTextIcon,
  LinkIcon,
  MessageSquareIcon,
  Minimize2Icon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@opencompany/ui/components/badge';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import type { Call } from '@/entities/call';
import { useBotPrivacy } from '../model/bot-privacy.ts';
import { Elapsed } from './elapsed.tsx';
import { IconButton } from '@opencompany/ui/components/icon-button';
import { InviteBotButton } from './invite-bot-button.tsx';

function Notice({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Badge variant="warning">
      {icon}
      {children}
    </Badge>
  );
}

/** The call's title and status, what bots can see and hear, and the actions around the call. */
export function CallHeader({
  call,
  title,
  calling,
  member,
  tools,
  captionsOn,
  onCaptionsChange,
  chatOpen,
  onChatChange,
  onCopyLink,
  onMinimize,
}: {
  call: Call | undefined;
  title: string;
  /** A direct call is still ringing. */
  calling: boolean;
  member: boolean;
  tools?: ReactNode;
  captionsOn: boolean;
  onCaptionsChange: (on: boolean) => void;
  chatOpen: boolean;
  onChatChange: (open: boolean) => void;
  onCopyLink?: (() => void) | undefined;
  onMinimize?: (() => void) | undefined;
}) {
  const privacy = useBotPrivacy(call);
  const showNotices = privacy.botsListening || call?.transcribing;
  return (
    <header className="shrink-0">
      <div className="flex h-12 items-center gap-2 px-4">
        <span
          className={cn('size-2 shrink-0 rounded-full bg-success', calling && 'animate-pulse')}
          aria-hidden
        />
        <h2 className="min-w-0 truncate text-sm font-medium">{title}</h2>
        {calling ? (
          <span className="shrink-0 text-xs text-muted-foreground">Calling…</span>
        ) : (
          call && <Elapsed since={call.startedAt} />
        )}
        <div className="-mr-1.5 ml-auto flex shrink-0 items-center gap-1">
          {privacy.botsPresent && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-pressed={privacy.showing}
                    className="max-sm:w-7 max-sm:px-0"
                    onClick={() => privacy.setShowing(!privacy.showing)}
                  />
                }
              >
                <EyeIcon />
                <span className="max-sm:sr-only">Show bots your video</span>
              </TooltipTrigger>
              <TooltipContent>Bots only see your camera and screen while this is on</TooltipContent>
            </Tooltip>
          )}
          {member && call && <InviteBotButton call={call} />}
          {tools}
          {privacy.botsPresent && (
            <IconButton
              label="Captions"
              tooltip="Captions from bots in the call"
              aria-pressed={captionsOn}
              onClick={() => onCaptionsChange(!captionsOn)}
            >
              <CaptionsIcon />
            </IconButton>
          )}
          {onCopyLink && (
            <IconButton label="Copy invite link" onClick={onCopyLink}>
              <LinkIcon />
            </IconButton>
          )}
          <IconButton label="Chat" aria-pressed={chatOpen} onClick={() => onChatChange(!chatOpen)}>
            <MessageSquareIcon />
          </IconButton>
          {onMinimize && (
            <IconButton
              label="Minimize"
              tooltip="Minimize — keep talking while you work"
              onClick={onMinimize}
            >
              <Minimize2Icon />
            </IconButton>
          )}
        </div>
      </div>
      {showNotices && (
        <div className="flex flex-wrap gap-1.5 px-4 pb-2">
          {privacy.botsListening && <Notice icon={<EarIcon />}>Bots can hear the call</Notice>}
          {call?.transcribing && <Notice icon={<FileTextIcon />}>Transcribing</Notice>}
        </div>
      )}
    </header>
  );
}
