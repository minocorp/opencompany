import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { Client as Procedure, InferClientInputs, InferClientOutputs } from '@orpc/client';
import type { ApiClient } from '@opencompany/server/router';

export type CallOptions = { idempotencyKey?: string };

// The server's client type spelled out procedure by procedure. Declarations are emitted from the inferred type of
// `api`, so the published SDK carries the inputs and outputs of the API and none of the server's own types.
type Spelled<T> =
  T extends Procedure<infer Context, infer Input, infer Output, infer Failure>
    ? Procedure<Context, Input, Output, Failure>
    : { [Key in keyof T]: Spelled<T[Key]> };
const spell = <T>() => undefined as unknown as { [Key in keyof T]: Spelled<T[Key]> };
const api = spell<ApiClient<CallOptions>>();

export type Client = typeof api;

export type Inputs = InferClientInputs<Client>;

export type Outputs = InferClientOutputs<Client>;

export type ClientOptions = {
  url: string | URL;
  token: string;
  fetch?: typeof fetch;
};

export function socketUrl(path: string, base: string | URL) {
  const url = new URL(path, base);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url;
}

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
