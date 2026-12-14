import { RoomAudioRenderer, RoomContext } from '@livekit/components-react';
import { useQueryClient } from '@tanstack/react-query';
import { Room, RoomEvent } from 'livekit-client';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { devicePreference } from '@/entities/call';
import { client, errorMessage, orpc } from '@/shared/api';

type CallSession = {
  room: Room;
  callId: string | null;
  connecting: boolean;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  join: (callId: string) => Promise<void>;
  leave: () => Promise<void>;
};

const SessionContext = createContext<CallSession | null>(null);

const signalUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;

export async function applyDevice(room: Room, device: 'microphone' | 'camera', enabled: boolean) {
  try {
    if (device === 'microphone') await room.localParticipant.setMicrophoneEnabled(enabled);
    else await room.localParticipant.setCameraEnabled(enabled);
    devicePreference.set({ [device]: enabled });
  } catch {
    toast.error(
      device === 'microphone'
        ? 'Allow microphone access in your browser to talk'
        : 'Allow camera access in your browser to share video',
    );
  }
}

export function CallProvider({
  children,
  expandOnJoin = false,
}: {
  children: ReactNode;
  expandOnJoin?: boolean;
}) {
  const queryClient = useQueryClient();
  const room = useMemo(() => new Room({ adaptiveStream: true, dynacast: true }), []);
  const [callId, setCallId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const onDisconnected = () => {
      setCallId(null);
      setExpanded(false);
    };
    const onData = (_payload: Uint8Array, _from: unknown, _kind: unknown, topic?: string) => {
      const id = room.name;
      if (topic === 'chat')
        void queryClient.invalidateQueries({
          queryKey: orpc.calls.messages.key({ input: { callId: id } }),
        });
      if (topic === 'requests') {
        void queryClient.invalidateQueries({ queryKey: orpc.calls.requests.key() });
        void queryClient.invalidateQueries({
          queryKey: orpc.calls.get.key({ input: { callId: id } }),
        });
      }
    };
    const onPeople = () =>
      void queryClient.invalidateQueries({
        queryKey: orpc.calls.get.key({ input: { callId: room.name } }),
      });
    room.on(RoomEvent.Disconnected, onDisconnected);
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantConnected, onPeople);
    room.on(RoomEvent.ParticipantDisconnected, onPeople);
    return () => {
      room.off(RoomEvent.Disconnected, onDisconnected);
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantConnected, onPeople);
      room.off(RoomEvent.ParticipantDisconnected, onPeople);
      void room.disconnect();
    };
  }, [room, queryClient]);

  useEffect(() => {
    if (!callId) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.key.toLowerCase() !== 'm')
        return;
      event.preventDefault();
      void applyDevice(room, 'microphone', !room.localParticipant.isMicrophoneEnabled);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [room, callId]);

  const session = useMemo<CallSession>(
    () => ({
      room,
      callId,
      connecting,
      expanded,
      setExpanded,
      async join(nextId) {
        if (nextId === callId) {
          setExpanded(true);
          return;
        }
        setConnecting(true);
        try {
          if (callId) await room.disconnect();
          const { token } = await client.calls.join({ callId: nextId });
          await room.connect(signalUrl(), token);
          setCallId(nextId);
          if (expandOnJoin) setExpanded(true);
          const preference = devicePreference.get();
          await applyDevice(room, 'microphone', preference.microphone);
          if (preference.camera) await applyDevice(room, 'camera', true);
        } catch (error) {
          toast.error(errorMessage(error));
        } finally {
          setConnecting(false);
        }
      },
      async leave() {
        await room.disconnect();
      },
    }),
    [room, callId, connecting, expanded, expandOnJoin],
  );

  return (
    <SessionContext value={session}>
      <RoomContext value={room}>
        {children}
        {callId && <RoomAudioRenderer />}
      </RoomContext>
    </SessionContext>
  );
}

export function useCallSession() {
  const session = use(SessionContext);
  if (!session) throw new Error('useCallSession needs a CallProvider');
  return session;
}
