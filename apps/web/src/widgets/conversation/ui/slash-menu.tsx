import { useEffect, useRef } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import { MemberAvatar, type Member } from '@/entities/member';
import { signature, type SlashCommand } from '../model/commands.ts';

function SourceIcon({ command, members }: { command: SlashCommand; members: Map<string, Member> }) {
  const bot = command.source.kind === 'bot' ? members.get(command.source.botId) : undefined;
  return bot ? (
    <MemberAvatar member={bot} className="size-5" />
  ) : (
    <span aria-hidden className="size-5 shrink-0" />
  );
}

export function SlashMenu({
  commands,
  highlighted,
  members,
  onHighlight,
  onChoose,
}: {
  commands: SlashCommand[];
  highlighted: number;
  members: Map<string, Member>;
  onHighlight: (index: number) => void;
  onChoose: (command: SlashCommand) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const withIcons = commands.some(({ source }) => source.kind === 'bot');
  useEffect(() => {
    list.current
      ?.querySelector(`[data-index="${highlighted}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  return (
    <div
      ref={list}
      role="listbox"
      aria-label="Commands"
      className="absolute inset-x-0 bottom-full z-20 mb-1 max-h-72 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-popover"
    >
      {commands.length === 0 ? (
        <p className="px-2 py-1.5 text-sm text-muted-foreground">No matching commands</p>
      ) : (
        commands.map((command, index) => (
          <div
            key={command.key}
            role="option"
            tabIndex={-1}
            data-index={index}
            aria-selected={index === highlighted}
            className={cn(
              'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm',
              index === highlighted && 'bg-accent text-accent-foreground',
            )}
            onMouseMove={() => onHighlight(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onChoose(command)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onChoose(command);
            }}
          >
            {withIcons && <SourceIcon command={command} members={members} />}
            <span className="shrink-0 font-medium">/{command.name}</span>
            {command.options.length > 0 && (
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {signature(command.options)}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {command.description}
            </span>
            {command.source.kind === 'bot' && (
              <span className="shrink-0 text-xs text-muted-foreground">
                {command.source.botName}
              </span>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export function CommandHint({ command }: { command: SlashCommand }) {
  return (
    <div className="absolute inset-x-0 bottom-full z-10 mb-1 flex items-center gap-2 truncate rounded-lg bg-popover px-3 py-1.5 text-xs text-muted-foreground shadow-popover">
      <span className="font-medium text-foreground">/{command.name}</span>
      <span className="font-mono">{signature(command.options)}</span>
      <span className="truncate">{command.description}</span>
    </div>
  );
}
