import { EarIcon, EarOffIcon, EllipsisIcon, LogOutIcon, MicIcon, MicOffIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import type { Call } from '@/entities/call';
import { DropdownMenuActions } from '@/shared/ui';
import { useBotSeat } from '../model/bot-seats.ts';

export function BotTileMenu({ callId, seat }: { callId: string; seat: Call['bots'][number] }) {
  const { setListening, setMuted, remove } = useBotSeat(callId, seat.botId, seat.name);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon-sm"
            variant="secondary"
            aria-label={`${seat.name} options`}
            className="absolute top-2 right-2 bg-black/55 text-white hover:bg-black/70"
          />
        }
      >
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuActions
          actions={[
            seat.listening
              ? {
                  label: 'Stop it from listening',
                  icon: EarOffIcon,
                  onSelect: () => setListening(false),
                }
              : { label: 'Let it listen', icon: EarIcon, onSelect: () => setListening(true) },
            seat.muted
              ? { label: 'Let it speak', icon: MicIcon, onSelect: () => setMuted(false) }
              : { label: 'Mute for everyone', icon: MicOffIcon, onSelect: () => setMuted(true) },
            { label: 'Remove from call', icon: LogOutIcon, destructive: true, onSelect: remove },
          ]}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
