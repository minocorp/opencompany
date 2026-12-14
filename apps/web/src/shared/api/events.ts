import type { QueryClient } from '@tanstack/react-query';
import type { Outputs } from './client.ts';

export type WorkspaceEvent = Outputs['events']['list'][number];

type EventContext = { queryClient: QueryClient; viewerId: string; workspaceId: string };

export type EventHandler = (event: WorkspaceEvent, context: EventContext) => void;
