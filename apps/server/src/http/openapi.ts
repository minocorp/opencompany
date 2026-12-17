import { OpenAPIGenerator } from '@orpc/openapi';
import { converter } from '../orpc/json-schema.ts';
import { router } from '../orpc/router.ts';

const methods = ['get', 'post', 'put', 'patch', 'delete'] as const;

/** The REST API as an OpenAPI document, grouped by area. */
export async function describeApi() {
  const document = await new OpenAPIGenerator({ converters: [converter] }).generate(router, {
    base: {
      info: { title: 'opencompany', version: '0.0.0' },
      servers: [{ url: '/api' }],
      security: [{ token: [] }],
      components: { securitySchemes: { token: { type: 'http', scheme: 'bearer' } } },
    },
  });
  for (const item of Object.values(document.paths ?? {}))
    for (const method of methods) {
      const operation = item[method];
      if (operation?.operationId) operation.tags = [operation.operationId.split('.')[0]!];
    }
  return document;
}
