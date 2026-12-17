import { SuggestionList, SuggestionOption } from '@/features/rich-text';
import { MemberAvatar, type Member } from '@/entities/member';
import { signature, type SlashCommand } from '../model/commands.ts';

/** What sits above the composer while a slash command is being typed. */
export type SlashSuggestion =
  | {
      kind: 'menu';
      commands: SlashCommand[];
      highlighted: number;
      onHighlight: (index: number) => void;
      onChoose: (command: SlashCommand) => void;
    }
  | { kind: 'hint'; command: SlashCommand };

function SourceIcon({ command, members }: { command: SlashCommand; members: Map<string, Member> }) {
  const bot = command.source.kind === 'bot' ? members.get(command.source.botId) : undefined;
  return bot ? (
    <MemberAvatar member={bot} size="xs" />
  ) : (
    <span aria-hidden className="size-4 shrink-0" />
  );
}

function SlashMenu({
  commands,
  highlighted,
  members,
  onHighlight,
  onChoose,
}: Extract<SlashSuggestion, { kind: 'menu' }> & { members: Map<string, Member> }) {
  const withIcons = commands.some(({ source }) => source.kind === 'bot');
  return (
    <SuggestionList
      label="Commands"
      empty={commands.length === 0 ? 'No matching commands' : undefined}
      className="absolute inset-x-0 bottom-full z-20 mb-1"
    >
      {commands.map((command, index) => (
        <SuggestionOption
          key={command.key}
          selected={index === highlighted}
          onHover={() => onHighlight(index)}
          onSelect={() => onChoose(command)}
        >
          {withIcons && <SourceIcon command={command} members={members} />}
          <span className="shrink-0 font-medium">/{command.name}</span>
          {command.options.length > 0 && (
            <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
              {signature(command.options)}
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            {command.description}
          </span>
          {command.source.kind === 'bot' && (
            <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
              {command.source.botName}
            </span>
          )}
        </SuggestionOption>
      ))}
    </SuggestionList>
  );
}

function CommandHint({ command }: { command: SlashCommand }) {
  return (
    <div className="absolute inset-x-0 bottom-full z-10 mb-1 flex items-center gap-2 overflow-hidden rounded-lg bg-popover px-3 py-1.5 text-xs text-muted-foreground shadow-popover">
      <span className="shrink-0 font-medium text-foreground">/{command.name}</span>
      <span className="min-w-0 truncate font-mono">{signature(command.options)}</span>
      <span className="min-w-0 truncate">{command.description}</span>
    </div>
  );
}

export function SlashAssist({
  suggestion,
  members,
}: {
  suggestion: SlashSuggestion | null;
  members: Map<string, Member>;
}) {
  if (!suggestion) return null;
  if (suggestion.kind === 'hint') return <CommandHint command={suggestion.command} />;
  return <SlashMenu {...suggestion} members={members} />;
}
