import {
  useActions,
  useBoundProp,
  type ComponentRegistry,
  type ComponentRenderProps,
} from '@json-render/react';
import { HashIcon } from 'lucide-react';
import { createContext, use, useId, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@opencompany/ui/components/button';
import { Checkbox } from '@opencompany/ui/components/checkbox';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@opencompany/ui/components/field';
import { Input } from '@opencompany/ui/components/input';
import { Textarea } from '@opencompany/ui/components/textarea';
import { cn } from '@opencompany/ui/lib/utils';
import { channelsQuery } from '@/entities/channel';
import { teamsQuery, useIssueSearch } from '@/entities/issue';
import { MemberAvatar, useMembers } from '@/entities/member';
import { OptionPicker } from '@/shared/ui';

export type Surroundings = {
  workspaceId: string;
  markdown: (text: string) => ReactNode;
  errors: Record<string, string>;
};

export const SurroundingsContext = createContext<Surroundings | null>(null);

const useSurroundings = () => use(SurroundingsContext)!;

type Confirm = {
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'default' | 'danger';
};

type Props<Shape> = ComponentRenderProps<
  Shape & { elementKey: string; confirms?: Record<string, Confirm> }
>;

const text = (value: unknown) =>
  typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';

function Card({ element, children }: Props<{ title?: string; description?: string }>) {
  const { markdown } = useSurroundings();
  return (
    <div className="grid max-w-lg gap-3 rounded-lg bg-muted/50 p-3">
      {(element.props.title || element.props.description) && (
        <div className="grid gap-1">
          {element.props.title && <p className="font-medium">{text(element.props.title)}</p>}
          {element.props.description && (
            <div className="text-muted-foreground">{markdown(text(element.props.description))}</div>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

function Text({ element }: Props<{ text: string }>) {
  return <>{useSurroundings().markdown(text(element.props.text))}</>;
}

function Fields({ element }: Props<{ fields: { label: string; value: string }[] }>) {
  const { markdown } = useSurroundings();
  return (
    <dl className="grid grid-cols-[minmax(0,auto)_1fr] gap-x-4 gap-y-1 text-sm">
      {element.props.fields.map((field, index) => (
        <div key={index} className="contents">
          <dt className="text-muted-foreground">{text(field.label)}</dt>
          <dd className="min-w-0">{markdown(text(field.value))}</dd>
        </div>
      ))}
    </dl>
  );
}

function Image({ element }: Props<{ url: string; alt: string; width?: number; height?: number }>) {
  return (
    <img
      src={element.props.url}
      alt={element.props.alt}
      width={element.props.width}
      height={element.props.height}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="max-h-80 max-w-full rounded-md object-contain"
    />
  );
}

function Context({ element }: Props<{ text: string }>) {
  return (
    <div className="text-xs text-muted-foreground">
      {useSurroundings().markdown(text(element.props.text))}
    </div>
  );
}

function Divider() {
  return <div aria-hidden className="my-1" />;
}

function Actions({ children }: Props<object>) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function Form({ element, children }: Props<{ title?: string }>) {
  return (
    <div
      role="group"
      aria-label={element.props.title ? text(element.props.title) : undefined}
      className="grid gap-3"
    >
      {element.props.title && <p className="font-medium">{text(element.props.title)}</p>}
      {children}
    </div>
  );
}

/** The style comes from a bot's JSON, so anything unknown falls back to outline. */
const buttonVariant = (style: unknown) =>
  style === 'primary' ? 'default' : style === 'danger' ? 'destructive' : 'outline';

function ButtonElement({
  element,
  emit,
}: Props<{
  label: string;
  style?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
  once?: boolean;
}>) {
  const { loadingActions } = useActions();
  const [confirming, setConfirming] = useState(false);
  const bound = element.on?.press;
  const actions = (Array.isArray(bound) ? bound : bound ? [bound] : []).map(({ action }) => action);
  const busy = actions.some((action) => loadingActions.has(action));
  const confirm = element.props.confirms?.press;
  const press = () => (confirm ? setConfirming(true) : emit('press'));
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant={buttonVariant(element.props.style)}
        loading={busy}
        disabled={element.props.disabled === true}
        onClick={press}
      >
        {text(element.props.label)}
      </Button>
      {confirm && (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={confirm.title}
          description={confirm.message}
          confirm={confirm.confirmLabel ?? text(element.props.label)}
          tone={element.props.style === 'danger' ? 'destructive' : 'default'}
          onConfirm={() => emit('press')}
        />
      )}
    </>
  );
}

type InputProps = { label: string; required?: boolean; description?: string };

/** What a control needs to point at its error message. */
const errorAria = (id: string, error: string | undefined) => ({
  'aria-invalid': Boolean(error),
  'aria-describedby': error ? `${id}-error` : undefined,
});

function Labelled({
  id,
  label,
  description,
  error,
  children,
  required,
  inline = false,
}: {
  id: string;
  label: string;
  description?: string | undefined;
  error?: string | undefined;
  required?: boolean | undefined;
  inline?: boolean;
  children: ReactNode;
}) {
  const heading = (
    <FieldLabel htmlFor={id}>
      {label}
      {required && <span aria-hidden="true">*</span>}
    </FieldLabel>
  );
  const notes = (
    <>
      {description && <FieldDescription>{description}</FieldDescription>}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </>
  );
  if (inline)
    return (
      <Field orientation="horizontal" data-invalid={Boolean(error)}>
        {children}
        <FieldContent>
          {heading}
          {notes}
        </FieldContent>
      </Field>
    );
  return (
    <Field data-invalid={Boolean(error)}>
      {heading}
      {children}
      {notes}
    </Field>
  );
}

function TextInput({
  element,
  bindings,
}: Props<
  InputProps & { value?: string; placeholder?: string; multiline?: boolean; maxLength?: number }
>) {
  const id = useId();
  const { errors } = useSurroundings();
  const [value, setValue] = useBoundProp<string>(element.props.value, bindings?.value);
  const error = errors[element.props.elementKey];
  const shared = {
    id,
    value: value ?? '',
    placeholder: element.props.placeholder,
    maxLength: element.props.maxLength,
    required: element.props.required,
    ...errorAria(id, error),
  };
  return (
    <Labelled
      id={id}
      label={text(element.props.label)}
      description={element.props.description}
      error={error}
      required={element.props.required}
    >
      {element.props.multiline ? (
        <Textarea {...shared} onChange={(event) => setValue(event.target.value)} />
      ) : (
        <Input {...shared} onChange={(event) => setValue(event.target.value)} />
      )}
    </Labelled>
  );
}

function CheckboxElement({ element, bindings }: Props<InputProps & { checked?: boolean }>) {
  const id = useId();
  const { errors } = useSurroundings();
  const [checked, setChecked] = useBoundProp<boolean>(element.props.checked, bindings?.checked);
  const error = errors[element.props.elementKey];
  return (
    <Labelled
      inline
      id={id}
      label={text(element.props.label)}
      description={element.props.description}
      error={error}
      required={element.props.required}
    >
      <Checkbox
        id={id}
        checked={checked === true}
        required={element.props.required}
        onCheckedChange={(next) => setChecked(next === true)}
        {...errorAria(id, error)}
      />
    </Labelled>
  );
}

type SelectProps = InputProps & {
  value?: string | string[];
  source?: 'options' | 'members' | 'channels' | 'issues' | 'teams';
  options?: { label: string; value: string }[];
  multiple?: boolean;
  placeholder?: string;
};

type Choice = { value: string; label: string; icon?: ReactNode };

function useChoices(
  source: SelectProps['source'],
  options: SelectProps['options'],
  selected: string[],
): { choices: Choice[]; search?: (query: string) => void } {
  const { workspaceId } = useSurroundings();
  const members = useMembers(workspaceId);
  const { data: channels = [] } = useQuery({
    ...channelsQuery(workspaceId),
    enabled: source === 'channels',
  });
  const issueSearch = useIssueSearch(workspaceId, selected, source === 'issues');
  const { data: teams = [] } = useQuery({
    ...teamsQuery(workspaceId),
    enabled: source === 'teams',
  });
  switch (source) {
    case 'members':
      return {
        choices: members.list.map((member) => ({
          value: member.userId,
          label: member.name,
          icon: <MemberAvatar member={member} size="xs" />,
        })),
      };
    case 'channels':
      return {
        choices: channels
          .filter((channel) => channel.kind === 'public' || channel.kind === 'private')
          .map((channel) => ({
            value: channel.id,
            label: channel.name ?? '',
            icon: <HashIcon className="size-4 text-muted-foreground" />,
          })),
      };
    case 'issues':
      return {
        choices: issueSearch.issues.map((issue) => ({
          value: issue.id,
          label: `${issue.identifier} ${issue.title}`,
        })),
        search: issueSearch.search,
      };
    case 'teams':
      return { choices: teams.map((team) => ({ value: team.id, label: team.name })) };
    default:
      return {
        choices: (options ?? []).map((option) => ({ value: option.value, label: option.label })),
      };
  }
}

function Select({ element, bindings }: Props<SelectProps>) {
  const id = useId();
  const { errors } = useSurroundings();
  const [value, setValue] = useBoundProp<string | string[]>(element.props.value, bindings?.value);
  const multiple = element.props.multiple === true;
  const selected = new Set(Array.isArray(value) ? value : value ? [value] : []);
  const { choices, search } = useChoices(element.props.source, element.props.options, [
    ...selected,
  ]);
  const chosen = choices.filter((choice) => selected.has(choice.value));
  const placeholder = element.props.placeholder ?? 'Choose…';
  const error = errors[element.props.elementKey];
  return (
    <Labelled
      id={id}
      label={text(element.props.label)}
      description={element.props.description}
      error={error}
      required={element.props.required}
    >
      <OptionPicker<string>
        placeholder={placeholder}
        multiple={multiple}
        trigger={
          <Button
            id={id}
            type="button"
            variant="field"
            className="w-full sm:w-64"
            {...errorAria(id, error)}
          >
            {chosen.length === 1 && chosen[0]!.icon}
            <span className={cn('truncate', chosen.length === 0 && 'text-muted-foreground')}>
              {chosen.length > 0 ? chosen.map(({ label }) => label).join(', ') : placeholder}
            </span>
          </Button>
        }
        options={choices}
        {...(search && { onSearch: search })}
        selected={(candidate) => selected.has(candidate)}
        onSelect={(candidate) => {
          if (!multiple) return setValue(candidate);
          const next = new Set(selected);
          if (next.has(candidate)) next.delete(candidate);
          else next.add(candidate);
          setValue([...next]);
        }}
      />
    </Labelled>
  );
}

function DateTimeInput({
  element,
  bindings,
}: Props<InputProps & { value?: string; kind?: 'date' | 'datetime' }>) {
  const id = useId();
  const { errors } = useSurroundings();
  const [value, setValue] = useBoundProp<string>(element.props.value, bindings?.value);
  const datetime = element.props.kind === 'datetime';
  const local = value ? (datetime ? toLocalInput(value) : value.slice(0, 10)) : '';
  const error = errors[element.props.elementKey];
  return (
    <Labelled
      id={id}
      label={text(element.props.label)}
      description={element.props.description}
      error={error}
      required={element.props.required}
    >
      <Input
        id={id}
        type={datetime ? 'datetime-local' : 'date'}
        value={local}
        required={element.props.required}
        className="sm:w-64"
        {...errorAria(id, error)}
        onChange={(event) =>
          setValue(
            datetime && event.target.value
              ? new Date(event.target.value).toISOString()
              : event.target.value,
          )
        }
      />
    </Labelled>
  );
}

function toLocalInput(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function Unknown() {
  return null;
}

export const registry: ComponentRegistry = {
  Card,
  Text,
  Fields,
  Image,
  Context,
  Divider,
  Actions,
  Button: ButtonElement,
  TextInput,
  Checkbox: CheckboxElement,
  Select,
  DateTimeInput,
  Form,
};

export const fallback = Unknown;
