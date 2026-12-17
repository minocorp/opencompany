import { RoomAudioRenderer, RoomContext } from '@livekit/components-react';
import { useQueryClient } from '@tanstack/react-query';
import { ConnectionState, Room, RoomEvent } from 'livekit-client';
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import { devicePreference } from '@/entities/call';
import { client, orpc, toastError } from '@/shared/api';
import { desktop } from '@/shared/lib';
import { followNoiseSuppression } from './noise-suppression.ts';

type CallSession = {
  room: Room;
  callId: string | null;
  connecting: boolean;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  /** Joins a call. Every way into a call goes through here, so leaving one for another is always asked first. */
  join: (callId: string, options?: { expand?: boolean }) => Promise<void>;
  /** Starts a call in a channel, or joins the one already going. */
  start: (channelId: string) => Promise<void>;
  /** Joins the call behind a call link, starting it when nobody is in yet. */
  enter: (code: string) => Promise<void>;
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
    // Hung up while the device was still starting: nothing to tell.
    if (room.state !== ConnectionState.Connected) return;
    toast.error(
      device === 'microphone'
        ? 'Allow microphone access in your browser to talk'
        : 'Allow camera access in your browser to share video',
    );
  }
}

async function pickDevices(room: Room) {
  for (const [kind, deviceId] of Object.entries(devicePreference.get().deviceIds))
    if (deviceId)
      await room.switchActiveDevice(kind as MediaDeviceKind, deviceId, false).catch(() => false);
}

export function CallProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // LiveKit would hang up on `beforeunload` too, before the browser asks whether to stay, so
  // the call hangs up here only once the page is really going.
  const room = useMemo(
    () => new Room({ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: false }),
    [],
  );
  const [callId, setCallId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [switching, setSwitching] = useState<(() => Promise<void>) | null>(null);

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
    const onPageLeave = () => void room.disconnect();
    const unfollow = followNoiseSuppression(room);
    room.on(RoomEvent.Disconnected, onDisconnected);
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantConnected, onPeople);
    room.on(RoomEvent.ParticipantDisconnected, onPeople);
    window.addEventListener('pagehide', onPageLeave);
    window.addEventListener('freeze', onPageLeave);
    return () => {
      window.removeEventListener('pagehide', onPageLeave);
      window.removeEventListener('freeze', onPageLeave);
      unfollow();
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

  // A reload or a closed tab drops the call, so the browser asks first. The desktop app
  // keeps its own windows, and there a blocked unload would only stop the app quitting.
  useEffect(() => {
    if (!callId || desktop) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [callId]);

  const session = useMemo<CallSession>(() => {
    const connect = async (target: () => Promise<string>, expand = false) => {
      setConnecting(true);
      try {
        const nextId = await target();
        if (nextId === callId) {
          setExpanded(true);
          return;
        }
        if (callId) await room.disconnect();
        const { token } = await client.calls.join({ callId: nextId });
        await room.connect(signalUrl(), token);
        setCallId(nextId);
        if (expand) setExpanded(true);
        await pickDevices(room);
        const preference = devicePreference.get();
        await applyDevice(room, 'microphone', preference.microphone);
        if (preference.camera) await applyDevice(room, 'camera', true);
      } catch (error) {
        toastError(error);
      } finally {
        setConnecting(false);
      }
    };
    const leaveFirst = (run: () => Promise<void>) => {
      if (!callId) return run();
      setSwitching(() => run);
      return Promise.resolve();
    };
    return {
      room,
      callId,
      connecting,
      expanded,
      setExpanded,
      join(nextId, options) {
        if (nextId === callId) {
          setExpanded(true);
          return Promise.resolve();
        }
        return leaveFirst(() => connect(() => Promise.resolve(nextId), options?.expand));
      },
      start(channelId) {
        return leaveFirst(() => connect(async () => (await client.calls.start({ channelId })).id));
      },
      enter(code) {
        return leaveFirst(() => connect(async () => (await client.callLinks.enter({ code })).id));
      },
      async leave() {
        await room.disconnect();
      },
    };
  }, [room, callId, connecting, expanded]);

  return (
    <SessionContext value={session}>
      <RoomContext value={room}>
        {children}
        {callId && <RoomAudioRenderer />}
        <ConfirmDialog
          open={switching !== null}
          onOpenChange={(open) => !open && setSwitching(null)}
          title="Leave your current call?"
          description="You’ll hang up on the call you’re in and join this one."
          confirm="Switch calls"
          tone="default"
          onConfirm={() => void switching?.()}
        />
      </RoomContext>
    </SessionContext>
  );
}

export function useCallSession() {
  const session = use(SessionContext);
  if (!session) throw new Error('useCallSession needs a CallProvider');
  return session;
}
