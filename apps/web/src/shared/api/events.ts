import type { QueryClient } from '@tanstack/react-query';
import type { Outputs } from './client.ts';

export type WorkspaceEvent = Outputs['events']['list'][number];

type StreamItem = Outputs['events']['subscribe'] extends AsyncIterable<infer Item> ? Item : never;

export type WorkspaceSignal = Exclude<StreamItem, { seq: number }>;

type EventContext = { queryClient: QueryClient; viewerId: string; workspaceId: string };

export type EventHandler = (event: WorkspaceEvent, context: EventContext) => void;
