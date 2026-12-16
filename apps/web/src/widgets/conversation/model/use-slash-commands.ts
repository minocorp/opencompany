import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Channel } from '@/entities/channel';
import { nameLookup, useMembers } from '@/entities/member';
import { openFormFrom } from '@/features/bot-ui';
import { openCreateIssue } from '@/features/create-issue';
import { client, orpc } from '@/shared/api';
import {
  optionsFromSchema,
  type CommandOption,
  type CommandValues,
  type SlashCommand,
} from './commands.ts';
import { addPendingCall } from './pending-calls.ts';

const leadingEmoji = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s*/u;

const option = (
  name: string,
  description: string,
  type: CommandOption['type'],
  required: boolean,
): CommandOption => ({ name, description, type, required, choices: [] });

export function useSlashCommands({
  workspaceId,
  channel,
  threadId,
  send,
}: {
  workspaceId: string;
  channel: Channel;
  threadId: string | null;
  send: (body: string) => void;
}): SlashCommand[] {
  const queryClient = useQueryClient();
  const members = useMembers(workspaceId);
  const { data: botTools = [] } = useQuery(
    orpc.tools.list.queryOptions({
      input: { workspaceId, surface: 'slash', channelId: channel.id },
    }),
  );
  const refreshChannels = () => queryClient.invalidateQueries({ queryKey: orpc.channels.key() });
  const room = channel.kind === 'public' || channel.kind === 'private';
  const label = room ? `#${channel.name}` : 'this conversation';

  const builtin = (
    name: string,
    description: string,
    options: CommandOption[],
    run: (values: CommandValues) => Promise<void>,
  ): SlashCommand => ({
    key: `builtin:${name}`,
    name,
    description,
    options,
    source: { kind: 'builtin' },
    run,
  });

  const builtins = [
    builtin(
      'issue',
      'Create an issue and share it here',
      [option('title', 'Issue title', 'string', false)],
      async ({ title }) =>
        openCreateIssue({
          ...(typeof title === 'string' && title && { title }),
          onCreated: ({ identifier }) => send(identifier),
        }),
    ),
    room &&
      builtin(
        'invite',
        `Add someone to ${label}`,
        [option('person', 'Who to add', 'user', true)],
        async ({ person }) => {
          const userId = String(person);
          await client.channels.addMember({ channelId: channel.id, userId });
          await refreshChannels();
          toast.success(`Added ${nameLookup(members.byId)(userId)} to ${label}`);
        },
      ),
    room &&
      builtin(
        'topic',
        'Set the channel topic',
        [option('topic', 'New topic, empty to clear', 'string', false)],
        async ({ topic }) => {
          await client.channels.update({ channelId: channel.id, topic: String(topic ?? '') });
          await refreshChannels();
          toast.success(topic ? 'Topic updated' : 'Topic cleared');
        },
      ),
    channel.joined &&
      builtin('mute', channel.muted ? `Unmute ${label}` : `Mute ${label}`, [], async () => {
        await client.channels.setMuted({ channelId: channel.id, muted: !channel.muted });
        await refreshChannels();
        toast.success(channel.muted ? `Unmuted ${label}` : `Muted ${label}`);
      }),
    room &&
      channel.joined &&
      builtin('leave', `Leave ${label}`, [], async () => {
        await client.channels.leave({ channelId: channel.id });
        await refreshChannels();
        toast.success(`Left ${label}`);
      }),
    builtin(
      'status',
      'Set your status, empty to clear',
      [option('status', 'An emoji and a few words', 'string', false)],
      async ({ status }) => {
        const text = String(status ?? '').trim();
        const emoji = leadingEmoji.exec(text)?.[1] ?? null;
        const words = emoji ? text.slice(leadingEmoji.exec(text)![0].length) : text;
        await client.users.updateProfile({
          status: text ? { emoji, text: words, expiresAt: null } : null,
        });
        toast.success(text ? 'Status set' : 'Status cleared');
      },
    ),
  ].filter((command): command is SlashCommand => Boolean(command));

  const fromBots = botTools.map((tool): SlashCommand => ({
    key: `${tool.botId}:${tool.name}`,
    name: tool.name,
    description: tool.description,
    options: optionsFromSchema(tool.inputSchema),
    source: { kind: 'bot', botId: tool.botId, botName: tool.botName },
    run: async (values) => {
      const outcome = await client.tools.invoke({
        botId: tool.botId,
        tool: tool.name,
        surface: 'slash',
        arguments: values,
        context: { channelId: channel.id, ...(threadId && { threadId }) },
      });
      if (openFormFrom(tool.botId, outcome) || outcome.status === 'completed') return;
      addPendingCall({
        id: outcome.callId,
        channelId: channel.id,
        threadId,
        botId: tool.botId,
        tool: tool.name,
        state:
          outcome.status === 'deferred'
            ? 'working'
            : outcome.status === 'offline'
              ? 'offline'
              : 'silent',
        startedAt: new Date(),
      });
    },
  }));

  return [...builtins, ...fromBots];
}
