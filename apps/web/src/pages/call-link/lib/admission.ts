type JoinRequest = {
  id: string;
  status: 'pending' | 'admitted' | 'denied';
  callId: string | null;
};

export function callToJoin(request: JoinRequest | undefined, triedRequestId: string | null) {
  if (request?.status !== 'admitted' || !request.callId) return null;
  return request.id === triedRequestId ? null : request.callId;
}
