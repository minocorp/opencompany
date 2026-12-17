import { orpc, type Outputs } from '@/shared/api';

export type Call = Outputs['calls']['get'];
export type CallParticipant = Call['participants'][number];
export type CallLink = Outputs['callLinks']['list'][number];
export type CallLinkLookup = Outputs['callLinks']['lookup'];

export const callsAvailableQuery = () =>
  orpc.calls.available.queryOptions({ staleTime: Number.POSITIVE_INFINITY });

export const activeCallsQuery = (workspaceId: string) =>
  orpc.calls.active.queryOptions({ input: { workspaceId } });

export const recentCallsQuery = (workspaceId: string) =>
  orpc.calls.recent.queryOptions({ input: { workspaceId } });

export const callQuery = (callId: string) => orpc.calls.get.queryOptions({ input: { callId } });

export const callMessagesQuery = (callId: string) =>
  orpc.calls.messages.queryOptions({ input: { callId } });

export const joinRequestsQuery = (callId: string) =>
  orpc.calls.requests.queryOptions({ input: { callId } });

export const callLinksQuery = (workspaceId: string) =>
  orpc.callLinks.list.queryOptions({ input: { workspaceId } });

export const callLinkQuery = (code: string) =>
  orpc.callLinks.lookup.queryOptions({ input: { code }, retry: false });
