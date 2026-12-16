import { useQuery } from '@tanstack/react-query';
import { HashIcon } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Checkbox } from '@opencompany/ui/components/checkbox';
import { Input } from '@opencompany/ui/components/input';
import { cn } from '@opencompany/ui/lib/utils';
import { channelsQuery } from '@/entities/channel';
import { useIssueSearch } from '@/entities/issue';
import { MemberAvatar, useMembers } from '@/entities/member';
import { toastError } from '@/shared/api';
import { OptionPicker } from '@/shared/ui';
import {
  isComplete,
  type CommandOption,
  type CommandValues,
  type SlashCommand,
} from '../model/commands.ts';

type Choice = { value: string; label: string; icon?: ReactNode };

function PickerField({
  choices,
  value,
  placeholder,
  onChange,
  onSearch,
}: {
  choices: Choice[];
  value: string | undefined;
  placeholder: string;
  onChange: (value: string) => void;
  onSearch?: (query: string) => void;
}) {
  const chosen = choices.find((choice) => choice.value === value);
  return (
    <OptionPicker<string>
      placeholder={placeholder}
      trigger={
        <Button variant="outline" size="sm" className="h-8 w-44 justify-start gap-2 font-normal">
          {chosen?.icon}
          <span className={cn('truncate', !chosen && 'text-muted-foreground')}>
            {chosen?.label ?? placeholder}
          </span>
        </Button>
      }
      options={choices}
      selected={(candidate) => candidate === value}
      onSelect={onChange}
      {...(onSearch && { onSearch })}
    />
  );
}

function OptionField({
  workspaceId,
  option,
  value,
  onChange,
  onSubmit,
}: {
  workspaceId: string;
  option: CommandOption;
  value: string | number | boolean | undefined;
  onChange: (value: string | number | boolean | undefined) => void;
  onSubmit: () => void;
}) {
  const members = useMembers(workspaceId);
  const { data: channels = [] } = useQuery({
    ...channelsQuery(workspaceId),
    enabled: option.type === 'channel',
  });
  const issueSearch = useIssueSearch(
    workspaceId,
    option.type === 'issue' && typeof value === 'string' ? [value] : [],
    option.type === 'issue',
  );
  const placeholder = option.description || option.name;
  const submitOnEnter = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onSubmit();
  };

  if (option.type === 'boolean')
    return (
      <Checkbox
        aria-label={option.name}
        checked={value === true}
        onCheckedChange={(checked) => onChange(checked)}
        className="my-2"
      />
    );
  if (option.choices.length > 0)
    return (
      <PickerField
        placeholder={placeholder}
        value={typeof value === 'string' ? value : undefined}
        choices={option.choices.map((choice) => ({ value: choice.value, label: choice.name }))}
        onChange={onChange}
      />
    );
  if (option.type === 'user')
    return (
      <PickerField
        placeholder={placeholder}
        value={typeof value === 'string' ? value : undefined}
        choices={members.list.map((member) => ({
          value: member.userId,
          label: member.name,
          icon: <MemberAvatar member={member} className="size-4" />,
        }))}
        onChange={onChange}
      />
    );
  if (option.type === 'channel')
    return (
      <PickerField
        placeholder={placeholder}
        value={typeof value === 'string' ? value : undefined}
        choices={channels
          .filter((channel) => channel.kind === 'public' || channel.kind === 'private')
          .map((channel) => ({
            value: channel.id,
            label: channel.name ?? '',
            icon: <HashIcon className="size-4 text-muted-foreground" />,
          }))}
        onChange={onChange}
      />
    );
  if (option.type === 'issue')
    return (
      <PickerField
        placeholder={placeholder}
        value={typeof value === 'string' ? value : undefined}
        choices={issueSearch.issues.map((issue) => ({
          value: issue.id,
          label: `${issue.identifier} ${issue.title}`,
        }))}
        onChange={onChange}
        onSearch={issueSearch.search}
      />
    );
  return (
    <Input
      aria-label={option.name}
      placeholder={placeholder}
      type={option.type === 'number' ? 'number' : 'text'}
      value={value === undefined ? '' : String(value)}
      className={option.type === 'number' ? 'w-28' : 'w-56'}
      onChange={(event) => {
        const text = event.currentTarget.value;
        onChange(option.type === 'number' ? (text === '' ? undefined : Number(text)) : text);
      }}
      onKeyDown={submitOnEnter}
    />
  );
}

export function CommandForm({
  workspaceId,
  command,
  initial,
  onCancel,
  onDone,
}: {
  workspaceId: string;
  command: SlashCommand;
  initial: CommandValues;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [values, setValues] = useState(initial);
  const [running, setRunning] = useState(false);
  const ready = isComplete(command.options, values);
  const container = useRef<HTMLDivElement>(null);
  const cancel = useRef(onCancel);
  useLayoutEffect(() => {
    cancel.current = onCancel;
  });

  useEffect(() => {
    const element = container.current;
    element?.querySelector<HTMLElement>('input, button')?.focus();
    const cancelOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      cancel.current();
    };
    element?.addEventListener('keydown', cancelOnEscape);
    return () => element?.removeEventListener('keydown', cancelOnEscape);
  }, []);

  const run = async () => {
    if (!ready || running) return;
    setRunning(true);
    try {
      await command.run(values);
      onDone();
    } catch (error) {
      toastError(error);
      setRunning(false);
    }
  };

  return (
    <div
      ref={container}
      role="group"
      aria-label={`/${command.name}`}
      className="rounded-xl bg-field p-2 transition-colors"
    >
      <div className="flex items-baseline gap-2 px-1">
        <span className="text-sm font-semibold">/{command.name}</span>
        <span className="truncate text-xs text-muted-foreground">
          {[command.source.kind === 'bot' && command.source.botName, command.description]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-3 px-1">
        {command.options.map((option) => (
          <label key={option.name} className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-muted-foreground">
              {option.name}
              {option.required && <span className="text-destructive"> *</span>}
            </span>
            <OptionField
              workspaceId={workspaceId}
              option={option}
              value={values[option.name]}
              onSubmit={() => void run()}
              onChange={(value) =>
                setValues((previous) => {
                  const { [option.name]: _, ...rest } = previous;
                  return value === undefined ? rest : { ...rest, [option.name]: value };
                })
              }
            />
          </label>
        ))}
        <div className="ml-auto flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" disabled={!ready || running} onClick={() => void run()}>
            Run
          </Button>
        </div>
      </div>
    </div>
  );
}
