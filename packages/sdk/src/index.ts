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
export { streamMessage, type MessageStream } from './stream.ts';
