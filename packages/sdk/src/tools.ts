import type { Ui } from '@opencompany/protocol/catalog';
import type { Client } from './client.ts';
import type { Person } from './events.ts';

export type Surface = 'slash' | 'message_action' | 'issue_action' | 'ui' | 'app' | 'voice' | 'mcp';

export type ToolContext = {
  channelId?: string | undefined;
  threadId?: string | null | undefined;
  messageId?: string | undefined;
  issueId?: string | undefined;
  elementId?: string | null | undefined;
  formId?: string | undefined;
  callId?: string | null | undefined;
  home?: true | undefined;
};

export type ToolResult = {
  content?: ({ type: 'text'; text: string } | { type: string; [key: string]: unknown })[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  _meta?: {
    opencompany?: {
      update?: { body?: string; ui?: Ui };
      ephemeral?: { body: string; ui?: Ui };
      form?: { title: string; ui: Ui };
      errors?: Record<string, string>;
    };
    [key: string]: unknown;
  };
};

export type ToolCall<Arguments = Record<string, unknown>> = {
  id: string;
  tool: string;
  surface: Surface;
  arguments: Arguments;
  context: ToolContext;
  user: Person | null;
  run: { id: string } | null;
  expiresAt: Date;
  signal: AbortSignal;
  client: Client | null;
  defer(): Promise<void>;
};

export type ToolHandler<Arguments = Record<string, unknown>> = (
  call: ToolCall<Arguments>,
) => Promise<ToolResult | string> | ToolResult | string;

export type Tools = Record<string, ToolHandler<any>>;

export function toResult(value: ToolResult | string): ToolResult {
  return typeof value === 'string' ? { content: [{ type: 'text', text: value }] } : value;
}

export function failure(error: unknown): ToolResult {
  const text = error instanceof Error ? error.message : 'The tool failed';
  return { content: [{ type: 'text', text }], isError: true };
}

export type CallData = {
  tool?: string;
  surface?: Surface;
  arguments?: Record<string, unknown>;
  context?: ToolContext & { user?: Person | null; userToken?: string | null };
};
