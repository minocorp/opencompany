import { useEffect, useEffectEvent } from 'react';
import { toast } from 'sonner';
import { declinedBy, onCallSignal } from '@/entities/call';
import { unknownPerson, type Member } from '@/entities/member';
import { ringFor, startRinging } from '../lib/ring.ts';
import { useCallSession } from '../model/call-session.tsx';

/**
 * While a direct call you started rings: you hear it ringing, and it hangs up by itself
 * when nobody answers in time or everyone declines. It goes away as soon as someone picks up.
 */
export function OutgoingCall({ callId, callees }: { callId: string; callees: Member[] }) {
  const { leave } = useCallSession();

  const hangUp = useEffectEvent((message: string) => {
    toast(message);
    void leave();
  });
  const onDeclined = useEffectEvent((userId: string) => {
    const declined = declinedBy(callId);
    const name = callees.find((callee) => callee.userId === userId)?.name ?? unknownPerson;
    if (callees.every((callee) => declined.has(callee.userId)))
      hangUp(callees.length === 1 ? `${name} declined the call` : 'Everyone declined the call');
    else toast(`${name} declined the call`);
  });

  useEffect(() => startRinging('outgoing'), []);
  useEffect(() => {
    const timer = setTimeout(() => hangUp('No answer'), ringFor);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    // Someone may have declined while you were still connecting.
    const earlier = [...declinedBy(callId)].at(-1);
    if (earlier) onDeclined(earlier);
    return onCallSignal((signal) => {
      if (signal.type === 'declined' && signal.callId === callId) onDeclined(signal.userId);
    });
  }, [callId]);

  return null;
}
