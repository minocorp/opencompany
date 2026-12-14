import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { InferClientInputs, InferClientOutputs } from '@orpc/client';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import type { ApiClient } from '@opencompany/server/router';
import { observeServerTime } from '../lib/index.ts';

const link = new RPCLink({
  url: '/rpc',
  origin: location.origin,
  async fetch(url, init) {
    const response = await fetch(url, init);
    observeServerTime(response.headers.get('date'));
    return response;
  },
});

export const client: ApiClient = createORPCClient(link);

export const orpc = createTanstackQueryUtils(client);

export type Inputs = InferClientInputs<ApiClient>;
export type Outputs = InferClientOutputs<ApiClient>;
