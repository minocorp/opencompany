import { z } from 'zod';

export const protocolVersion = 1;

export const subprotocol = 'opencompany.v1';

export const ClientFrame = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('start'),
    maxInFlight: z.number().int().min(1).max(100).default(10),
    types: z.array(z.string()).max(100).optional(),
  }),
  z.object({ op: z.literal('ack'), id: z.string() }),
  z.object({ op: z.literal('nack'), id: z.string(), retry: z.boolean().default(true) }),
  z.object({ op: z.literal('extend'), id: z.string() }),
  z.object({ op: z.literal('respond'), id: z.uuid(), result: z.record(z.string(), z.json()) }),
  z.object({ op: z.literal('defer'), id: z.uuid() }),
]);

export type ClientFrame = z.infer<typeof ClientFrame>;

export type EventFrame = {
  op: 'event';
  id: string;
  seq: number | null;
  type: string;
  createdAt: string;
  actor: { id: string; name: string; kind: string } | null;
  run: { id: string } | null;
  data: unknown;
};

export type CallFrame = {
  op: 'call';
  id: string;
  type: string;
  expiresAt: string;
  run: { id: string } | null;
  data: unknown;
};

export type ServerFrame =
  | {
      op: 'hello';
      version: number;
      connectionId: string;
      bot: { id: string; name: string; workspaceId: string };
    }
  | EventFrame
  | CallFrame
  | { op: 'cancel'; id: string; runId: string }
  | { op: 'error'; message: string };

export const closeCodes = {
  unauthorized: 4001,
  removed: 4003,
  heartbeat: 4008,
  tooManyConnections: 4009,
  unsupportedVersion: 4010,
  protocolError: 4011,
} as const;
