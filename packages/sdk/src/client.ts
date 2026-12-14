import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { InferClientInputs, InferClientOutputs } from '@orpc/client';
import type { ApiClient } from '@opencompany/server/router';

export type CallOptions = { idempotencyKey?: string };

export type Client = ApiClient<CallOptions>;

export type Inputs = InferClientInputs<Client>;

export type Outputs = InferClientOutputs<Client>;

export type ClientOptions = {
  url: string | URL;
  token: string;
  fetch?: typeof fetch;
};

export function createClient(options: ClientOptions): Client {
  const base = new URL(options.url);
  const link = new RPCLink<CallOptions>({
    url: '/rpc',
    origin: base.origin,
    headers: ({ context }) => ({
      authorization: `Bearer ${options.token}`,
      ...(context.idempotencyKey && { 'idempotency-key': context.idempotencyKey }),
    }),
    ...(options.fetch && { fetch: options.fetch }),
  });
  return createORPCClient(link);
}
