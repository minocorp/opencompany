import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Channel } from '@/entities/channel';
import { issueQuery } from '@/entities/issue';
import type { Member } from '@/entities/member';
import { toastError } from '@/shared/api';
import {
  isComplete,
  matchCommands,
  parseArguments,
  readCommand,
  type CommandValues,
  type SlashCommand,
} from '../model/commands.ts';
import { useSlashCommands } from '../model/use-slash-commands.ts';
import { CommandForm } from './command-form.tsx';
import type { ComposerAssist, ComposerControls } from './composer.tsx';
import { CommandHint, SlashMenu } from './slash-menu.tsx';

const typingName = /^\/([a-z0-9_-]*)$/i;

export function useSlashAssist({
  workspaceId,
  channel,
  threadId,
  members,
  send,
}: {
  workspaceId: string;
  channel: Channel;
  threadId: string | null;
  members: Map<string, Member>;
  send: (body: string) => void;
}) {
  const queryClient = useQueryClient();
  const commands = useSlashCommands({ workspaceId, channel, threadId, send });
  const controls = useRef<ComposerControls | null>(null);
  const [text, setText] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const [form, setForm] = useState<{ command: SlashCommand; initial: CommandValues } | null>(null);

  const typing = typingName.exec(text);
  const menuOpen = Boolean(typing) && dismissed !== text;
  const matches = typing && menuOpen ? matchCommands(commands, typing[1]!) : [];
  const active = Math.min(highlighted, Math.max(matches.length - 1, 0));

  const find = (name: string) =>
    commands.find((command) => command.key === chosenKey && command.name === name) ??
    commands.find((command) => command.name === name);

  const typed = readCommand(text);
  const hinted = !menuOpen && typed && /\s/.test(text) ? find(typed.name) : undefined;

  const execute = (command: SlashCommand, values: CommandValues) => {
    if (!isComplete(command.options, values)) {
      setForm({ command, initial: values });
      return;
    }
    command.run(values).catch(toastError);
  };

  const choose = (command: SlashCommand) => {
    setChosenKey(command.key);
    if (command.options.length === 0) {
      controls.current?.setText('');
      execute(command, {});
    } else controls.current?.setText(`/${command.name} `);
  };

  const issueId = (identifier: string) =>
    queryClient.fetchQuery(issueQuery(workspaceId, identifier)).then(
      (issue) => issue.id,
      () => undefined,
    );

  const assist: ComposerAssist = {
    onTextChange: (next) => {
      setText(next);
      setHighlighted(0);
    },
    onKeyDown: (event) => {
      if (!menuOpen || matches.length === 0) {
        if (menuOpen && event.key === 'Escape') {
          setDismissed(text);
          return true;
        }
        return false;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setHighlighted((active + step + matches.length) % matches.length);
        return true;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        choose(matches[active]!);
        return true;
      }
      if (event.key === 'Escape') {
        setDismissed(text);
        return true;
      }
      return false;
    },
    overlay: menuOpen ? (
      <SlashMenu
        commands={matches}
        highlighted={active}
        members={members}
        onHighlight={setHighlighted}
        onChoose={choose}
      />
    ) : (
      hinted && hinted.options.length > 0 && <CommandHint command={hinted} />
    ),
  };

  const intercept = (plain: string): 'message' | 'handled' | 'keep' => {
    if (!plain.startsWith('/')) return 'message';
    const parsed = readCommand(plain);
    const command = parsed && find(parsed.name);
    if (!parsed || !command) {
      toast.error(`${plain.split(/\s/, 1)[0]} isn’t a command`, {
        description: 'To send it as a message, start it with a space.',
      });
      return 'keep';
    }
    void parseArguments(command.options, parsed.rest, { issueId }).then((values) =>
      execute(command, values),
    );
    return 'handled';
  };

  const submit = (
    enabled: boolean,
    plain: string,
    attachments: readonly unknown[],
    deliver: () => void,
  ) => {
    if (enabled && attachments.length === 0) {
      const outcome = intercept(plain);
      if (outcome === 'keep') return false;
      if (outcome === 'handled') return true;
    }
    deliver();
    return true;
  };

  const commandForm = form && (
    <CommandForm
      key={form.command.key}
      workspaceId={workspaceId}
      command={form.command}
      initial={form.initial}
      onCancel={() => {
        setForm(null);
        window.requestAnimationFrame(() => controls.current?.setText(`/${form.command.name} `));
      }}
      onDone={() => {
        setForm(null);
        window.requestAnimationFrame(() => controls.current?.setText(''));
      }}
    />
  );

  return { assist, controls, submit, commandForm };
}
