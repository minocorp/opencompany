import { orpc, type EventHandler } from '@/shared/api';

type CallSignal =
  | { type: 'started'; callId: string; actorId: string | null }
  | { type: 'declined'; callId: string; userId: string };

const listeners = new Set<(signal: CallSignal) => void>();

export function onCallSignal(listener: (signal: CallSignal) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const handleCallEvent: EventHandler = (event, { queryClient }) => {
  if (
    event.type === 'call.started' ||
    event.type === 'call.updated' ||
    event.type === 'call.ended'
  ) {
    void queryClient.invalidateQueries({ queryKey: orpc.calls.active.key() });
    void queryClient.invalidateQueries({
      queryKey: orpc.calls.get.key({ input: { callId: event.data.callId } }),
    });
    void queryClient.invalidateQueries({
      queryKey: orpc.calls.requests.key({ input: { callId: event.data.callId } }),
    });
  }
  if (event.type === 'call.started')
    for (const listener of listeners)
      listener({ type: 'started', callId: event.data.callId, actorId: event.actorId });
  if (event.type === 'call.declined')
    for (const listener of listeners)
      listener({ type: 'declined', callId: event.data.callId, userId: event.data.userId });
  if (event.type === 'call.knocked')
    void queryClient.invalidateQueries({ queryKey: orpc.calls.requests.key() });
  if (
    event.type.startsWith('call_link') ||
    event.type === 'call.started' ||
    event.type === 'call.ended'
  )
    void queryClient.invalidateQueries({ queryKey: orpc.callLinks.list.key() });
};
