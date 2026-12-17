import { useTracks } from '@livekit/components-react';
import { useQuery } from '@tanstack/react-query';
import { Track } from 'livekit-client';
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
import { useState } from 'react';
import { Badge } from '@opencompany/ui/components/badge';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { callQuery, type CallParticipant } from '@/entities/call';
import type { Member } from '@/entities/member';
import { useBotPrivacy } from '../model/bot-privacy.ts';
import { Captions } from './captions.tsx';
import { CallChat } from './call-chat.tsx';
import { CallControls } from './call-controls.tsx';
import { Elapsed } from './elapsed.tsx';
import { InviteBotButton } from './invite-bot-button.tsx';
import { CalleeTile, ParticipantTile } from './participant-tile.tsx';

function Notice({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <Badge variant="warning">
      {icon}
      {children}
    </Badge>
  );
}

/** A grid cell that fits its tile at 16:9, as large as the cell allows. */
function Cell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 min-w-0 items-center justify-center [container-type:size]">
      {children}
    </div>
  );
}

const fitted = 'aspect-video w-[min(100cqw,calc(100cqh*16/9))]';

function gridColumns(count: number) {
  if (count <= 1) return 'grid-cols-1';
  if (count <= 4) return 'grid-cols-1 sm:grid-cols-2';
  if (count <= 9) return 'grid-cols-2 lg:grid-cols-3';
  return 'grid-cols-3 lg:grid-cols-4';
}

export function CallStage({
  callId,
  title,
  member,
  tools,
  callees = [],
  onMinimize,
  onCopyLink,
}: {
  callId: string;
  title: string;
  member: boolean;
  tools?: ReactNode;
  /** People a direct call is still ringing, shown as tiles until they pick up. */
  callees?: Member[];
  onMinimize?: (() => void) | undefined;
  onCopyLink?: (() => void) | undefined;
}) {
  const { data: call } = useQuery(callQuery(callId));
  const people = new Map<string, CallParticipant>(
    (call?.participants ?? []).map((person) => [person.userId, person]),
  );
  const [chatOpen, setChatOpen] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const privacy = useBotPrivacy(call);
  const seats = new Map(call?.bots.map((seat) => [seat.botId, seat]) ?? []);
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const screens = tracks.filter(({ source }) => source === Track.Source.ScreenShare);
  const cameras = tracks.filter(({ source }) => source === Track.Source.Camera);
  const featured = screens[0];
  const personOf = (identity: string) => people.get(identity);
  const tileProps = (identity: string) => ({
    person: personOf(identity),
    seat: seats.get(identity),
    callId,
  });

  return (
    <section
      aria-label={`Call: ${title}`}
      className="flex size-full min-h-0 flex-col bg-background"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 px-3">
        <span
          className={cn('size-2 rounded-full bg-success', callees.length > 0 && 'animate-pulse')}
          aria-hidden
        />
        <h2 className="min-w-0 truncate text-sm font-medium">{title}</h2>
        <span className="flex-1">
          {callees.length > 0 ? (
            <span className="text-xs text-muted-foreground">Calling…</span>
          ) : (
            call && <Elapsed since={call.startedAt} />
          )}
        </span>
        {privacy.botsListening && <Notice icon={<EarIcon />}>Bots can hear the call</Notice>}
        {call?.transcribing && <Notice icon={<FileTextIcon />}>Transcribing</Notice>}
        {privacy.botsPresent && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="sm"
                  variant={privacy.showing ? 'secondary' : 'ghost'}
                  aria-pressed={privacy.showing}
                  className="h-7 gap-1 text-xs"
                  onClick={() => privacy.setShowing(!privacy.showing)}
                />
              }
            >
              <EyeIcon />
              {privacy.showing ? 'Bots see your video' : 'Show bots your video'}
            </TooltipTrigger>
            <TooltipContent>Bots only see your camera and screen while this is on</TooltipContent>
          </Tooltip>
        )}
        {member && call && <InviteBotButton call={call} />}
        {tools}
        {privacy.botsPresent && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-sm"
                  variant={captionsOn ? 'secondary' : 'ghost'}
                  aria-label="Captions"
                  aria-pressed={captionsOn}
                  onClick={() => setCaptionsOn((on) => !on)}
                />
              }
            >
              <CaptionsIcon />
            </TooltipTrigger>
            <TooltipContent>Captions from bots in the call</TooltipContent>
          </Tooltip>
        )}
        {onCopyLink && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label="Copy invite link"
                  onClick={onCopyLink}
                />
              }
            >
              <LinkIcon />
            </TooltipTrigger>
            <TooltipContent>Copy invite link</TooltipContent>
          </Tooltip>
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-sm"
                variant={chatOpen ? 'secondary' : 'ghost'}
                aria-label="Chat"
                aria-pressed={chatOpen}
                onClick={() => setChatOpen((open) => !open)}
              />
            }
          >
            <MessageSquareIcon />
          </TooltipTrigger>
          <TooltipContent>Chat</TooltipContent>
        </Tooltip>
        {onMinimize && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button size="icon-sm" variant="ghost" aria-label="Minimize" onClick={onMinimize} />
              }
            >
              <Minimize2Icon />
            </TooltipTrigger>
            <TooltipContent>Minimize — keep talking while you work</TooltipContent>
          </Tooltip>
        )}
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col gap-3 p-3">
          {featured ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              <ParticipantTile
                trackRef={featured}
                person={personOf(featured.participant.identity)}
                className="min-h-0 flex-1 bg-black"
              />
              <div className="flex shrink-0 gap-3 overflow-auto lg:w-56 lg:flex-col">
                {cameras.map((trackRef) => (
                  <ParticipantTile
                    key={trackRef.participant.identity}
                    trackRef={trackRef}
                    {...tileProps(trackRef.participant.identity)}
                    className="aspect-video w-48 shrink-0 lg:w-full"
                  />
                ))}
              </div>
            </div>
          ) : (
            <div
              className={cn(
                'grid min-h-0 flex-1 auto-rows-fr gap-3',
                gridColumns(cameras.length + callees.length),
              )}
            >
              {cameras.map((trackRef) => (
                <Cell key={trackRef.participant.identity}>
                  <ParticipantTile
                    trackRef={trackRef}
                    {...tileProps(trackRef.participant.identity)}
                    className={fitted}
                  />
                </Cell>
              ))}
              {callees.map((callee) => (
                <Cell key={callee.userId}>
                  <CalleeTile member={callee} className={fitted} />
                </Cell>
              ))}
            </div>
          )}
          {captionsOn && <Captions people={people} />}
          <div className="flex shrink-0 justify-center">
            <CallControls size="lg" />
          </div>
        </div>
        {chatOpen && (
          <aside aria-label="Call chat" className="flex w-80 shrink-0 flex-col shadow-popover">
            <CallChat callId={callId} people={people} />
          </aside>
        )}
      </div>
    </section>
  );
}
