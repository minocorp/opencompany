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
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import { callQuery, type CallParticipant } from '@/entities/call';
import { useBotPrivacy } from '../model/bot-privacy.ts';
import { Captions } from './captions.tsx';
import { CallChat } from './call-chat.tsx';
import { CallControls } from './call-controls.tsx';
import { InviteBotButton } from './invite-bot-button.tsx';
import { JoinRequests } from './join-requests.tsx';
import { ParticipantTile } from './participant-tile.tsx';

function Notice({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300 [&_svg]:size-3">
      {icon}
      {children}
    </span>
  );
}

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
  onMinimize,
  onCopyLink,
}: {
  callId: string;
  title: string;
  member: boolean;
  tools?: ReactNode;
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
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3">
        <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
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
        <span className="text-xs text-muted-foreground tabular-nums">
          {cameras.length} {cameras.length === 1 ? 'person' : 'people'}
        </span>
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
              className={cn('grid min-h-0 flex-1 auto-rows-fr gap-3', gridColumns(cameras.length))}
            >
              {cameras.map((trackRef) => (
                <ParticipantTile
                  key={trackRef.participant.identity}
                  trackRef={trackRef}
                  {...tileProps(trackRef.participant.identity)}
                />
              ))}
            </div>
          )}
          {captionsOn && <Captions people={people} />}
          {member && call?.linkId && (
            <div className="absolute top-5 right-5 w-80 max-w-[calc(100%-2.5rem)]">
              <JoinRequests callId={callId} />
            </div>
          )}
          <div className="flex shrink-0 justify-center">
            <CallControls size="lg" />
          </div>
        </div>
        {chatOpen && (
          <aside aria-label="Call chat" className="flex w-80 shrink-0 flex-col border-l">
            <CallChat callId={callId} people={people} />
          </aside>
        )}
      </div>
    </section>
  );
}
