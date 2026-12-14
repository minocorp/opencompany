import {
  AccessToken,
  DataPacket_Kind,
  RoomServiceClient,
  TrackSource,
  WebhookReceiver,
} from 'livekit-server-sdk';

export type MediaEvent =
  | { type: 'joined'; callId: string; userId: string }
  | { type: 'left'; callId: string; userId: string }
  | { type: 'finished'; callId: string };

export type Media = {
  url: string;
  open(callId: string): Promise<void>;
  token(callId: string, user: { id: string; name: string }): Promise<string>;
  inspect(callIds: string[]): Promise<Map<string, string[]>>;
  close(callId: string): Promise<void>;
  notify(callId: string, topic: string): Promise<void>;
  receive(body: string, authorization: string | undefined): Promise<MediaEvent | null>;
};

export type MediaConfig = { url: string; apiKey: string; apiSecret: string };

const roomSettings = { emptyTimeout: 30, departureTimeout: 30, maxParticipants: 100 };

export function createMedia({ url, apiKey, apiSecret }: MediaConfig): Media {
  const rooms = new RoomServiceClient(url, apiKey, apiSecret);
  const webhooks = new WebhookReceiver(apiKey, apiSecret);
  const encoder = new TextEncoder();

  return {
    url,
    async open(callId) {
      await rooms.createRoom({ name: callId, ...roomSettings });
    },
    async token(callId, user) {
      const token = new AccessToken(apiKey, apiSecret, {
        identity: user.id,
        name: user.name,
        ttl: '10m',
      });
      token.addGrant({
        room: callId,
        roomJoin: true,
        canSubscribe: true,
        canPublish: true,
        canPublishData: true,
        canPublishSources: [
          TrackSource.MICROPHONE,
          TrackSource.CAMERA,
          TrackSource.SCREEN_SHARE,
          TrackSource.SCREEN_SHARE_AUDIO,
        ],
      });
      return token.toJwt();
    },
    async inspect(callIds) {
      if (callIds.length === 0) return new Map();
      const live = await rooms.listRooms(callIds);
      const entries = await Promise.all(
        live.map(async (room) => {
          const participants = await rooms.listParticipants(room.name);
          return [room.name, participants.map(({ identity }) => identity)] as const;
        }),
      );
      return new Map(entries);
    },
    async close(callId) {
      await rooms.deleteRoom(callId).catch(() => {});
    },
    async notify(callId, topic) {
      await rooms.sendData(callId, encoder.encode(topic), DataPacket_Kind.RELIABLE, { topic });
    },
    async receive(body, authorization) {
      const event = await webhooks.receive(body, authorization);
      const callId = event.room?.name;
      if (!callId) return null;
      const userId = event.participant?.identity;
      if (event.event === 'participant_joined' && userId) return { type: 'joined', callId, userId };
      if (event.event === 'participant_left' && userId) return { type: 'left', callId, userId };
      if (event.event === 'room_finished') return { type: 'finished', callId };
      return null;
    },
  };
}
