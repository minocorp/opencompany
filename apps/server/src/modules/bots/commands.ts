import { and, eq } from 'drizzle-orm';
import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { members } from '@opencompany/db/schema';
import type { Database } from '@opencompany/db';
import type { CommandArguments, CommandOption as StoredOption } from '@opencompany/db/schema';
import { requireChannel } from '../channels/access.ts';
import { requireIssue } from '../issues/access.ts';

const Slug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,31}$/, 'Use up to 32 lowercase letters, digits, - or _');

const CommandOption = z.object({
  name: Slug,
  description: z.string().trim().max(100).default(''),
  type: z.enum(['string', 'number', 'boolean', 'user', 'channel', 'issue']).default('string'),
  required: z.boolean().default(false),
  choices: z
    .array(z.object({ name: z.string().trim().min(1).max(100), value: z.string().max(100) }))
    .max(25)
    .default([]),
});

export const CommandDefinition = z
  .object({
    name: Slug,
    description: z.string().trim().max(100).default(''),
    options: z.array(CommandOption).max(10).default([]),
  })
  .refine(
    ({ options }) => new Set(options.map(({ name }) => name)).size === options.length,
    'Option names must be unique',
  )
  .refine(
    ({ options }) =>
      options.every(
        (option, index) => option.required || options.slice(index).every((rest) => !rest.required),
      ),
    'Put required options before optional ones',
  );

export const Command = z.object({
  botId: z.uuid(),
  name: z.string(),
  description: z.string(),
  options: z.array(CommandOption),
});

export const Arguments = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

const invalid = (message: string) => new ORPCError('BAD_REQUEST', { message });

export async function checkArguments(
  db: Database,
  options: StoredOption[],
  given: CommandArguments,
  scope: { workspaceId: string; userId: string },
): Promise<CommandArguments> {
  const known = new Set(options.map(({ name }) => name));
  for (const name of Object.keys(given))
    if (!known.has(name)) throw invalid(`Unknown option ${name}`);

  const checked: CommandArguments = {};
  for (const option of options) {
    const value = given[option.name];
    if (value === undefined || value === '') {
      if (option.required) throw invalid(`${option.name} is required`);
      continue;
    }
    checked[option.name] = await checkValue(db, option, value, scope);
  }
  return checked;
}

async function checkValue(
  db: Database,
  option: StoredOption,
  value: string | number | boolean,
  scope: { workspaceId: string; userId: string },
) {
  const wrong = () => invalid(`${option.name} must be a ${option.type}`);
  switch (option.type) {
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) throw wrong();
      return value;
    case 'boolean':
      if (typeof value !== 'boolean') throw wrong();
      return value;
    case 'string':
      if (typeof value !== 'string' || value.length > 2000) throw wrong();
      if (option.choices.length > 0 && !option.choices.some((choice) => choice.value === value))
        throw invalid(`${option.name} must be one of its choices`);
      return value;
    case 'user': {
      const parsed = z.uuid().safeParse(value);
      if (!parsed.success) throw wrong();
      const [member] = await db
        .select({ userId: members.userId })
        .from(members)
        .where(and(eq(members.workspaceId, scope.workspaceId), eq(members.userId, parsed.data)));
      if (!member) throw invalid(`${option.name} is not in this workspace`);
      return parsed.data;
    }
    case 'channel': {
      const parsed = z.uuid().safeParse(value);
      if (!parsed.success) throw wrong();
      const channel = await requireChannel(db, parsed.data, scope.userId);
      if (channel.workspaceId !== scope.workspaceId) throw wrong();
      return parsed.data;
    }
    case 'issue': {
      const parsed = z.uuid().safeParse(value);
      if (!parsed.success) throw wrong();
      const issue = await requireIssue(db, parsed.data, scope.userId);
      if (issue.workspaceId !== scope.workspaceId) throw wrong();
      return parsed.data;
    }
  }
}
