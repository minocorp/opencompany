import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Channel } from '@/entities/channel';
import { useMembers } from '@/entities/member';
import { openCreateIssue } from '@/features/create-issue';
import { client, orpc } from '@/shared/api';
import type { CommandOption, CommandValues, SlashCommand } from './commands.ts';
import { addInvocation } from './invocations.ts';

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
  const { data: botCommands = [] } = useQuery(
    orpc.commands.list.queryOptions({ input: { channelId: channel.id } }),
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
          toast.success(`Added ${members.byId.get(userId)?.name ?? 'them'} to ${label}`);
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

  const fromBots = botCommands.map((command): SlashCommand => ({
    key: `${command.botId}:${command.name}`,
    name: command.name,
    description: command.description,
    options: command.options,
    source: { kind: 'bot', botId: command.botId, botName: command.botName },
    run: async (values) => {
      const { invocationId, reachable } = await client.commands.invoke({
        channelId: channel.id,
        ...(threadId && { threadId }),
        botId: command.botId,
        name: command.name,
        arguments: values,
      });
      addInvocation({
        id: invocationId,
        channelId: channel.id,
        threadId,
        botId: command.botId,
        name: command.name,
        state: reachable ? 'working' : 'offline',
        startedAt: new Date(),
      });
    },
  }));

  return [...builtins, ...fromBots];
}
