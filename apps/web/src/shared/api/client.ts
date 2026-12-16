import { createORPCClient, DynamicLink } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { RPCLink as SocketLink } from '@orpc/client/websocket';
import type { InferClientInputs, InferClientOutputs } from '@orpc/client';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import type { ApiClient } from '@opencompany/server/router';
import { observeServerTime } from '../lib/index.ts';
import { errorCode } from './errors.ts';

const http = new RPCLink({
  url: '/rpc',
  origin: location.origin,
  async fetch(url, init) {
    const response = await fetch(url, init);
    observeServerTime(response.headers.get('date'));
    return response;
  },
});

/**
 * Streams that stay open share one WebSocket per tab. Over HTTP/1.1 each held one of the six
 * connections a browser opens to a host, so six tabs left none for loading a page.
 */
const streams = new Set(['events.subscribe', 'notifications.stream']);

let socket: WebSocket | undefined;

const streaming = new SocketLink({
  connect: () =>
    (socket = new WebSocket(
      `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/rpc/socket`,
    )),
  reconnect: true,
  interceptors: [
    async (options) => {
      try {
        return await options.next();
      } catch (error) {
        // The socket keeps its handshake's cookie: shake hands again with the current one.
        if (errorCode(error) === 'UNAUTHORIZED') socket?.close();
        throw error;
      }
    },
  ],
});

export const client: ApiClient = createORPCClient(
  new DynamicLink((_options, path) => (streams.has(path.join('.')) ? streaming : http)),
);

export const orpc = createTanstackQueryUtils(client);

export type Inputs = InferClientInputs<ApiClient>;
export type Outputs = InferClientOutputs<ApiClient>;
