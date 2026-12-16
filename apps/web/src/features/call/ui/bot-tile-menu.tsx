import { EarIcon, EarOffIcon, LogOutIcon, MicIcon, MicOffIcon } from 'lucide-react';
import type { Call } from '@/entities/call';
import { ActionsMenu } from '@/shared/ui';
import { useBotSeat } from '../model/bot-seats.ts';

export function BotTileMenu({ callId, seat }: { callId: string; seat: Call['bots'][number] }) {
  const { setListening, setMuted, remove } = useBotSeat(callId, seat.botId, seat.name);
  return (
    <ActionsMenu
      label={`${seat.name} options`}
      variant="secondary"
      triggerClassName="absolute top-2 right-2 bg-black/55 text-white hover:bg-black/70"
      className="min-w-52"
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
  );
}
