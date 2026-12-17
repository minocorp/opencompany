import { useTracks, type TrackReferenceOrPlaceholder } from '@livekit/components-react';
import { useQuery } from '@tanstack/react-query';
import { Track } from 'livekit-client';
import type { ReactNode } from 'react';
import { useEffect, useEffectEvent, useState } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import { callQuery, type Call, type CallParticipant } from '@/entities/call';
import type { Member } from '@/entities/member';
import { isTypingTarget } from '@/shared/lib';
import { SidePanel } from '@/shared/ui';
import { CallChat } from './call-chat.tsx';
import { CallControls } from './call-controls.tsx';
import { CallHeader } from './call-header.tsx';
import { Captions } from './captions.tsx';
import { CalleeTile, ParticipantTile } from './participant-tile.tsx';

/** A grid cell that fits its tile at 16:9, as large as the cell allows. */
function Cell({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex min-h-32 min-w-0 shrink-0 items-center justify-center [container-type:size]',
        className,
      )}
    >
      {children}
    </div>
  );
}

const fitted = 'aspect-video w-[min(100cqw,calc(100cqh*16/9))]';

/** How wide a cell is: the grid gets more columns as the call gets bigger and the screen wider. */
function cellWidth(count: number) {
  if (count <= 1) return 'basis-full';
  if (count <= 4) return 'basis-full sm:basis-[calc((100%-0.75rem)/2)]';
  if (count <= 9) return 'basis-[calc((100%-0.75rem)/2)] lg:basis-[calc((100%-1.5rem)/3)]';
  return 'basis-[calc((100%-1.5rem)/3)] lg:basis-[calc((100%-2.25rem)/4)]';
}

type Tiles = {
  /** Props for the tile of whoever owns a track. */
  tileProps: (identity: string) => {
    person: CallParticipant | undefined;
    seat: Call['bots'][number] | undefined;
    callId: string;
  };
  cameras: TrackReferenceOrPlaceholder[];
  callees: Member[];
};

/**
 * Everyone as equal tiles. The last row is centered, and a crowd scrolls instead of shrinking
 * the tiles past use.
 */
function ParticipantGrid({ cameras, callees, tileProps }: Tiles) {
  const width = cellWidth(cameras.length + callees.length);
  return (
    <div className="-m-1 flex min-h-0 flex-1 flex-wrap content-stretch justify-center gap-3 overflow-y-auto p-1">
      {cameras.map((trackRef) => (
        <Cell key={trackRef.participant.identity} className={width}>
          <ParticipantTile
            trackRef={trackRef}
            {...tileProps(trackRef.participant.identity)}
            className={fitted}
          />
        </Cell>
      ))}
      {callees.map((callee) => (
        <Cell key={callee.userId} className={width}>
          <CalleeTile member={callee} className={fitted} />
        </Cell>
      ))}
    </div>
  );
}

/** One shared screen large, with everyone else, and any other shares, in a strip beside it. */
function ScreenShareLayout({
  featured,
  otherScreens,
  cameras,
  callees,
  tileProps,
}: Tiles & {
  featured: TrackReferenceOrPlaceholder;
  otherScreens: TrackReferenceOrPlaceholder[];
}) {
  const stripTile = 'aspect-video w-48 shrink-0 lg:w-full';
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
      <ParticipantTile
        trackRef={featured}
        {...tileProps(featured.participant.identity)}
        className="min-h-0 flex-1 bg-black"
      />
      <div className="-m-1 flex shrink-0 gap-3 overflow-auto p-1 lg:w-60 lg:flex-col">
        {[...otherScreens, ...cameras].map((trackRef) => (
          <ParticipantTile
            key={`${trackRef.participant.identity}:${trackRef.source}`}
            trackRef={trackRef}
            {...tileProps(trackRef.participant.identity)}
            className={stripTile}
          />
        ))}
        {callees.map((callee) => (
          <CalleeTile key={callee.userId} member={callee} className={stripTile} />
        ))}
      </div>
    </div>
  );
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
  const [featured, ...otherScreens] = screens;
  const tiles: Tiles = {
    cameras,
    callees,
    tileProps: (identity) => ({
      person: people.get(identity),
      seat: seats.get(identity),
      callId,
    }),
  };

  // Escape closes the chat first (the panel does that itself), then minimizes the call.
  const canMinimize = onMinimize !== undefined;
  const minimizeOnEscape = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key === 'Escape' &&
      !event.defaultPrevented &&
      !chatOpen &&
      !isTypingTarget(event.target)
    )
      onMinimize?.();
  });
  useEffect(() => {
    if (!canMinimize) return;
    const listener = (event: KeyboardEvent) => minimizeOnEscape(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [canMinimize]);

  return (
    <section
      aria-label={`Call: ${title}`}
      className="flex size-full min-h-0 flex-col bg-background"
    >
      <CallHeader
        call={call}
        title={title}
        calling={callees.length > 0}
        member={member}
        tools={tools}
        captionsOn={captionsOn}
        onCaptionsChange={setCaptionsOn}
        chatOpen={chatOpen}
        onChatChange={setChatOpen}
        onCopyLink={onCopyLink}
        onMinimize={onMinimize}
      />
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col gap-3 p-4">
          {featured ? (
            <ScreenShareLayout featured={featured} otherScreens={otherScreens} {...tiles} />
          ) : (
            <ParticipantGrid {...tiles} />
          )}
          {captionsOn && <Captions people={people} />}
          <div className="flex shrink-0 justify-center">
            <CallControls size="lg" />
          </div>
        </div>
        {chatOpen && (
          <SidePanel
            label="Call chat"
            title="Chat"
            onClose={() => setChatOpen(false)}
            className="shadow-popover"
          >
            <CallChat callId={callId} people={people} className="px-4 pb-4" />
          </SidePanel>
        )}
      </div>
    </section>
  );
}
