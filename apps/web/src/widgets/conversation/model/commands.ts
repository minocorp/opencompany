import type { Outputs } from '@/shared/api';

export type CommandOption = {
  name: string;
  description: string;
  type: 'string' | 'number' | 'boolean' | 'user' | 'channel' | 'issue';
  required: boolean;
  choices: { name: string; value: string }[];
};

export type CommandValues = Record<string, string | number | boolean>;

type CommandSource = { kind: 'builtin' } | { kind: 'bot'; botId: string; botName: string };

export type SlashCommand = {
  key: string;
  name: string;
  description: string;
  options: CommandOption[];
  source: CommandSource;
  run: (values: CommandValues) => Promise<void>;
};

export type Resolvers = {
  issueId: (identifier: string) => Promise<string | undefined>;
};

type Value = CommandValues[string] | undefined;

type ToolSchema = Outputs['tools']['list'][number]['inputSchema'];

type Property = {
  type?: string;
  description?: string;
  format?: string;
  enum?: (string | number)[];
};

const formats: Record<string, CommandOption['type']> = {
  'opencompany.user': 'user',
  'opencompany.channel': 'channel',
  'opencompany.issue': 'issue',
};

export function optionsFromSchema(schema: ToolSchema): CommandOption[] {
  const properties = (schema.properties ?? {}) as Record<string, Property>;
  const required = new Set((schema.required ?? []) as string[]);
  return Object.entries(properties).map(([name, property]) => ({
    name,
    description: property.description ?? '',
    type:
      (property.format ? formats[property.format] : undefined) ??
      (property.type === 'boolean'
        ? 'boolean'
        : property.type === 'number' || property.type === 'integer'
          ? 'number'
          : 'string'),
    required: required.has(name),
    choices: (property.enum ?? []).map((value) => ({ name: String(value), value: String(value) })),
  }));
}

const mentionPattern = /^<@([0-9a-f-]{36})>$/i;
const channelPattern = /^<#([0-9a-f-]{36})>$/i;
const issuePattern = /^[A-Z][A-Z0-9]*-\d+$/;
const truthy = new Set(['true', 'yes', 'on', '1']);
const falsy = new Set(['false', 'no', 'off', '0']);

const commandPattern = /^\/([a-z0-9][a-z0-9_-]*)(?:\s+([\s\S]*))?$/i;

export function readCommand(text: string) {
  const match = commandPattern.exec(text.trim());
  return match ? { name: match[1]!.toLowerCase(), rest: (match[2] ?? '').trim() } : null;
}

export function signature(options: CommandOption[]) {
  return options.map(({ name, required }) => (required ? `<${name}>` : `[${name}]`)).join(' ');
}

function convert(
  option: CommandOption,
  token: string,
  resolvers: Resolvers,
): Value | Promise<Value> {
  switch (option.type) {
    case 'string': {
      if (option.choices.length === 0) return token;
      const lower = token.toLowerCase();
      return option.choices.find(
        (choice) => choice.value.toLowerCase() === lower || choice.name.toLowerCase() === lower,
      )?.value;
    }
    case 'number': {
      const value = Number(token);
      return token !== '' && Number.isFinite(value) ? value : undefined;
    }
    case 'boolean': {
      const lower = token.toLowerCase();
      return truthy.has(lower) ? true : falsy.has(lower) ? false : undefined;
    }
    case 'user':
      return mentionPattern.exec(token)?.[1]?.toLowerCase();
    case 'channel':
      return channelPattern.exec(token)?.[1]?.toLowerCase();
    case 'issue': {
      const identifier = token.toUpperCase();
      return issuePattern.test(identifier) ? resolvers.issueId(identifier) : undefined;
    }
  }
}

export async function parseArguments(options: CommandOption[], rest: string, resolvers: Resolvers) {
  const values: CommandValues = {};
  let remaining = rest.trim();
  for (const [index, option] of options.entries()) {
    if (!remaining) break;
    const last = index === options.length - 1;
    const takesRest = option.type === 'string' && option.choices.length === 0 && last;
    const token = takesRest ? remaining : remaining.split(/\s+/, 1)[0]!;
    const value = await convert(option, token, resolvers);
    if (value === undefined) break;
    values[option.name] = value;
    remaining = remaining.slice(token.length).trim();
  }
  return values;
}

export const isComplete = (options: CommandOption[], values: CommandValues) =>
  options.every(({ name, required }) => !required || (values[name] ?? '') !== '');

export function matchCommands(commands: SlashCommand[], query: string) {
  const lower = query.toLowerCase();
  return commands
    .filter(({ name }) => name.includes(lower))
    .toSorted((a, b) => Number(!a.name.startsWith(lower)) - Number(!b.name.startsWith(lower)));
}
