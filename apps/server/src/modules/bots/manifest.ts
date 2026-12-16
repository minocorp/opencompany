import { createHash } from 'node:crypto';
import { z } from 'zod';

export const Scope = z.enum([
  'messages:read',
  'messages:write',
  'channels:read',
  'channels:write',
  'members:read',
  'issues:read',
  'issues:write',
  'projects:read',
  'projects:write',
  'documents:read',
  'documents:write',
  'files:read',
  'files:write',
  'search',
  'calls:join',
  'dm:initiate',
  'events:read',
]);

export type Scope = z.infer<typeof Scope>;

const baselineScopes: Scope[] = [
  'messages:read',
  'messages:write',
  'channels:read',
  'members:read',
  'files:read',
];

export const Surface = z.enum([
  'slash',
  'message_action',
  'issue_action',
  'ui',
  'app',
  'voice',
  'mcp',
]);

export type Surface = z.infer<typeof Surface>;

const ObservedType = z.enum([
  'message.created',
  'message.updated',
  'message.deleted',
  'reaction.added',
  'reaction.removed',
  'issue.created',
  'issue.updated',
  'issue.deleted',
  'document.created',
  'document.updated',
  'document.deleted',
  'project.created',
  'project.updated',
  'project_update.created',
  'member.joined',
  'member.removed',
  'channel.created',
  'channel.archived',
  'channel.member_joined',
  'channel.member_left',
  'call.started',
  'call.ended',
]);

const Slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,31}$/, 'Use up to 32 lowercase letters, digits, - or _');

const FlatProperty = z.object({
  type: z.enum(['string', 'number', 'integer', 'boolean']),
  description: z.string().optional(),
  enum: z
    .array(z.union([z.string(), z.number()]))
    .max(25)
    .optional(),
  format: z.string().optional(),
});

export const InputSchema = z
  .looseObject({
    type: z.literal('object'),
    properties: z.record(z.string(), z.json()).default({}),
    required: z.array(z.string()).default([]),
  })
  .refine(
    (schema) => {
      try {
        z.fromJSONSchema(schema as z.core.JSONSchema.JSONSchema);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'inputSchema is not a valid JSON Schema' },
  );

export type InputSchema = z.infer<typeof InputSchema>;

const ResourceUri = z.string().regex(/^ui:\/\/[\w.-]+\/[\w./-]+$/, 'Use ui://<bot>/<path>');

function isFlat(schema: InputSchema) {
  const properties = Object.values(schema.properties);
  return (
    properties.length <= 10 &&
    properties.every((property) => FlatProperty.safeParse(property).success)
  );
}

export const Tool = z
  .object({
    name: Slug,
    title: z.string().trim().max(100).optional(),
    description: z.string().trim().max(1000).default(''),
    inputSchema: InputSchema.default({ type: 'object', properties: {}, required: [] }),
    surfaces: z.array(Surface).min(1).max(7).default(['slash']),
    who: z.object({ roles: z.array(z.enum(['admin', 'member'])).min(1) }).optional(),
    _meta: z.object({ ui: z.object({ resourceUri: ResourceUri }).optional() }).optional(),
  })
  .refine((tool) => !tool.surfaces.includes('slash') || isFlat(tool.inputSchema), {
    message: 'Slash tools take up to 10 string, number, integer or boolean inputs',
    path: ['inputSchema'],
  })
  .refine((tool) => !tool.surfaces.includes('app') || tool._meta?.ui, {
    message: 'App tools need _meta.ui.resourceUri',
    path: ['_meta'],
  });

export type Tool = z.infer<typeof Tool>;

const Domain = z.string().regex(/^https:\/\/[\w.*-]+(:\d+)?$/, 'Use https://host');

const Resource = z.object({
  uri: ResourceUri,
  text: z.string().max(512 * 1024),
  csp: z
    .object({
      connectDomains: z.array(Domain).max(20).default([]),
      resourceDomains: z.array(Domain).max(20).default([]),
      frameDomains: z.array(Domain).max(20).default([]),
    })
    .default({ connectDomains: [], resourceDomains: [], frameDomains: [] }),
});

type Resource = z.infer<typeof Resource>;

export const Subscription = z
  .object({
    type: ObservedType,
    scope: z.enum(['member_channels', 'teams', 'workspace']).default('member_channels'),
    teamIds: z.array(z.uuid()).max(50).optional(),
  })
  .refine((subscription) => subscription.scope !== 'teams' || subscription.teamIds?.length, {
    message: 'List teamIds for a teams subscription',
  });

export type Subscription = z.infer<typeof Subscription>;

const unique = <Item>(items: Item[], key: (item: Item) => string) =>
  new Set(items.map(key)).size === items.length;

export const Manifest = z
  .object({
    version: z.literal(1),
    description: z.string().trim().max(500).optional(),
    acceptBots: z.boolean().default(false),
    scopes: z.array(Scope).default([]),
    subscriptions: z.array(Subscription).max(50).default([]),
    tools: z.array(Tool).max(100).default([]),
    resources: z.array(Resource).max(20).default([]),
    home: z.object({ resourceUri: ResourceUri }).optional(),
  })
  .refine(({ tools }) => unique(tools, ({ name }) => name), 'Tool names must be unique')
  .refine(({ resources }) => unique(resources, ({ uri }) => uri), 'Resource URIs must be unique')
  .refine(
    ({ tools, resources, home }) => {
      const uris = new Set(resources.map(({ uri }) => uri));
      const used = [
        ...tools.flatMap((tool) => tool._meta?.ui?.resourceUri ?? []),
        home?.resourceUri,
      ];
      return used.every((uri) => uri === undefined || uris.has(uri));
    },
    { message: 'Every resourceUri must be listed in resources' },
  );

export type Manifest = z.infer<typeof Manifest>;

export const emptyManifest: Manifest = Manifest.parse({ version: 1 });

export function hashManifest(manifest: Manifest) {
  return createHash('sha256').update(canonical(manifest)).digest('hex');
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  return JSON.stringify(value);
}

export const Escalation = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('scope'), scope: Scope }),
  z.object({ kind: z.literal('subscription'), subscription: Subscription }),
  z.object({ kind: z.literal('resource'), uri: z.string() }),
  z.object({ kind: z.literal('domain'), uri: z.string(), domain: z.string() }),
]);

export type Escalation = z.infer<typeof Escalation>;

export function escalations(approved: Manifest, next: Manifest): Escalation[] {
  const granted = new Set([...baselineScopes, ...approved.scopes]);
  const found: Escalation[] = next.scopes
    .filter((scope) => !granted.has(scope))
    .map((scope) => ({ kind: 'scope', scope }));

  const subscribed = new Set(approved.subscriptions.map(canonical));
  for (const subscription of next.subscriptions)
    if (!subscribed.has(canonical(subscription)))
      found.push({ kind: 'subscription', subscription });

  const resources = new Map(approved.resources.map((resource) => [resource.uri, resource]));
  for (const resource of next.resources) {
    const previous = resources.get(resource.uri);
    if (previous?.text !== resource.text) found.push({ kind: 'resource', uri: resource.uri });
    const known = new Set(previous ? domainsOf(previous) : []);
    for (const domain of domainsOf(resource))
      if (!known.has(domain)) found.push({ kind: 'domain', uri: resource.uri, domain });
  }
  return found;
}

function domainsOf(resource: Resource) {
  return [
    ...resource.csp.connectDomains,
    ...resource.csp.resourceDomains,
    ...resource.csp.frameDomains,
  ];
}

const GrantedScopes = z.object({ scopes: z.array(Scope).default([]) });

export function grantedScopes(manifest: unknown): Scope[] {
  const scopes = manifest ? GrantedScopes.parse(manifest).scopes : [];
  return [...new Set([...baselineScopes, ...scopes])];
}
