export { ORPCError as OpencompanyError } from '@orpc/client';
export { describeCatalog, catalogVersion, type Ui, type Spec } from '@opencompany/protocol/catalog';
export { applyPatches, type Patch } from '@opencompany/protocol/patch';
export {
  createClient,
  type CallOptions,
  type Client,
  type ClientOptions,
  type Inputs,
  type Outputs,
} from './client.ts';
export {
  openDocument,
  type DocumentBlock,
  type DocumentSession,
  type Placement,
  type TextEdit,
} from './document.ts';
export type {
  Event,
  KnownType,
  Message,
  Issue,
  Run,
  Person,
  MessageReason,
  Change,
} from './events.ts';
export type { CallInvitation, EventContext, EventHandler, InvitationHandler } from './handlers.ts';
export { serve, GatewayClosed, type ServeOptions } from './serve.ts';
export { handleWebhook, verifyWebhook, type WebhookOptions } from './webhook.ts';
export type { ToolCall, ToolContext, ToolHandler, ToolResult, Tools, Surface } from './tools.ts';
export { streamMessage } from './stream.ts';
