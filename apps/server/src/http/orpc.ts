import type { MiddlewareHandler } from 'hono';
import { RPCHandler } from '@orpc/server/fetch';
import { OpenAPIGenerator } from '@orpc/openapi';
import { OpenAPIHandler } from '@orpc/openapi/fetch';
import { OpenAPIReferenceHandlerPlugin } from '@orpc/openapi/plugins';
import {
  RequestHeadersPlugin,
  RequestLimitHandlerPlugin,
  ResponseHeadersPlugin,
} from '@orpc/server/plugins';
import { identify } from '../auth/actor.ts';
import { router } from '../orpc/router.ts';
import type { Context } from '../orpc/base.ts';
import type { Services } from '../services.ts';

type Handler = Pick<RPCHandler<Context>, 'handle'>;

const formOverhead = 1024 * 1024;

export function rpc(services: Services) {
  return mount(new RPCHandler(router, { plugins: plugins(services) }), '/rpc', services);
}

export function openApi(services: Services) {
  const spec = () =>
    new OpenAPIGenerator().generate(router, {
      base: { info: { title: 'opencompany', version: '0.0.0' } },
    });
  const handler = new OpenAPIHandler(router, {
    plugins: [
      ...plugins(services),
      new OpenAPIReferenceHandlerPlugin({ spec, docsTitle: 'opencompany API' }),
    ],
  });
  return mount(handler, '/api', services);
}

function plugins(services: Services) {
  return [
    new RequestLimitHandlerPlugin<Context>({ maxBodySize: services.maxUploadBytes + formOverhead }),
    new RequestHeadersPlugin<Context>(),
    new ResponseHeadersPlugin<Context>(),
  ];
}

function mount(handler: Handler, prefix: `/${string}`, services: Services): MiddlewareHandler {
  return async (c, next) => {
    const actor = await identify(c.req.raw.headers, services.db);
    const { matched, response } = await handler.handle(c.req.raw, {
      prefix,
      context: { ...services, actor },
    });
    if (matched) return c.newResponse(response.body, response);
    await next();
  };
}
