import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import {
  ArrowLeftIcon,
  CircleDashedIcon,
  CopyIcon,
  FilePlusIcon,
  InboxIcon,
  KeyboardIcon,
  LinkIcon,
  MonitorIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SignalIcon,
  SquarePenIcon,
  SunIcon,
  UserRoundCheckIcon,
  UserRoundIcon,
  UserRoundXIcon,
  HexagonIcon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { avatarGradient } from '@opencompany/ui/components/avatar';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@opencompany/ui/components/command';
import { channelLabel, channelsQuery, ChannelIcon } from '@/entities/channel';
import { DocumentIcon, documentsQuery, documentTitle } from '@/entities/document';
import {
  issueLink,
  issueQuery,
  issuesQuery,
  priorities,
  PriorityIcon,
  StatusIcon,
  teamsQuery,
  useUpdateIssue,
} from '@/entities/issue';
import { MemberAvatar, useMembers } from '@/entities/member';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { CreateChannelDialog } from '@/features/create-channel';
import { openCreateIssue } from '@/features/create-issue';
import { openShortcuts } from '@/features/keyboard-shortcuts';
import { useCreateDocument } from '@/features/manage-document';
import { errorMessage, orpc } from '@/shared/api';
import { copyText, modifierKey } from '@/shared/lib';

type Page = 'root' | 'status' | 'priority' | 'assignee';

const pageTitles: Record<Exclude<Page, 'root'>, string> = {
  status: 'Change status…',
  priority: 'Set priority…',
  assignee: 'Assign to…',
};

export function CommandMenu({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page>('root');
  const [search, setSearch] = useState('');
  const [creatingChannel, setCreatingChannel] = useState(false);
  const navigate = useNavigate();
  const { setTheme } = useTheme();
  const createDocument = useCreateDocument(workspace);
  const update = useUpdateIssue();
  const members = useMembers(workspace.id);
  const { identifier } = useParams({ strict: false });
  const query = search.trim();

  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const { data: channels = [] } = useQuery({ ...channelsQuery(workspace.id), enabled: open });
  const { data: documents = [] } = useQuery({ ...documentsQuery(workspace.id), enabled: open });
  const { data: found = [] } = useQuery({
    ...issuesQuery(workspace.id, { query, limit: 8 }),
    enabled: open && query.length > 0 && page === 'root',
    placeholderData: keepPreviousData,
  });
  const { data: current } = useQuery({
    ...issueQuery(workspace.id, identifier?.toUpperCase() ?? ''),
    enabled: open && Boolean(identifier),
  });
  const currentTeam = teams.find(({ id }) => id === current?.teamId);
  const openDirect = useMutation(
    orpc.channels.openDirect.mutationOptions({
      onSuccess: (channel) =>
        void navigate({
          to: '/$workspace/c/$channelId',
          params: { workspace: workspace.slug, channelId: channel.id },
        }),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  const show = (next: boolean) => {
    setOpen(next);
    setPage('root');
    setSearch('');
  };

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setOpen((previous) => !previous);
      setPage('root');
      setSearch('');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const run = (action: () => void) => () => {
    show(false);
    action();
  };
  const go = (to: string, params: Record<string, string> = {}) =>
    run(() => void navigate({ to, params: { workspace: workspace.slug, ...params } }));
  const openPage = (next: Page) => () => {
    setPage(next);
    setSearch('');
  };

  const back = (event: KeyboardEvent) => {
    if (page === 'root') return;
    if (event.key === 'Escape' || (event.key === 'Backspace' && search === '')) {
      event.preventDefault();
      event.stopPropagation();
      setPage('root');
    }
  };

  const item = (
    key: string,
    label: ReactNode,
    icon: ReactNode,
    onSelect: () => void,
    shortcut?: string,
  ) => (
    <CommandItem key={key} value={key} onSelect={onSelect}>
      {icon}
      <span className="truncate">{label}</span>
      {shortcut && <CommandShortcut>{shortcut}</CommandShortcut>}
    </CommandItem>
  );

  const rootPage = (
    <>
      {current && currentTeam && (
        <CommandGroup heading={`${current.identifier} ${current.title}`}>
          {item('Change status', 'Change status…', <CircleDashedIcon />, openPage('status'), 'S')}
          {item('Set priority', 'Set priority…', <SignalIcon />, openPage('priority'), 'P')}
          {item('Assign to', 'Assign to…', <UserRoundIcon />, openPage('assignee'), 'A')}
          {current.assigneeId === viewer.id
            ? item(
                'Unassign me',
                'Unassign me',
                <UserRoundXIcon />,
                run(() => update(current, { assigneeId: null })),
              )
            : item(
                'Assign to me',
                'Assign to me',
                <UserRoundCheckIcon />,
                run(() => update(current, { assigneeId: viewer.id })),
              )}
          {item(
            'Copy issue link',
            'Copy issue link',
            <LinkIcon />,
            run(() => void copyText(issueLink(workspace.slug, current.identifier), 'Link copied')),
          )}
          {item(
            'Copy identifier',
            `Copy ${current.identifier}`,
            <CopyIcon />,
            run(() => void copyText(current.identifier, 'Copied')),
          )}
        </CommandGroup>
      )}
      <CommandGroup heading="Create">
        {item(
          'New issue',
          'New issue',
          <SquarePenIcon />,
          run(() => openCreateIssue()),
          'C',
        )}
        {item(
          'New page',
          'New page',
          <FilePlusIcon />,
          run(() => createDocument()),
        )}
        {item(
          'New channel',
          'New channel',
          <PlusIcon />,
          run(() => setCreatingChannel(true)),
        )}
      </CommandGroup>
      {query && found.length > 0 && (
        <CommandGroup heading="Issues">
          {found.map((issue) => {
            const status = teams
              .find(({ id }) => id === issue.teamId)
              ?.statuses.find(({ id }) => id === issue.statusId);
            return item(
              `issue ${issue.identifier} ${issue.title}`,
              <>
                <span className="text-muted-foreground">{issue.identifier}</span> {issue.title}
              </>,
              status ? <StatusIcon status={status} /> : <CircleDashedIcon />,
              go('/$workspace/issue/$identifier', { identifier: issue.identifier }),
            );
          })}
        </CommandGroup>
      )}
      {query && (
        <>
          <CommandGroup heading="Pages">
            {documents.map((document) =>
              item(
                `page ${documentTitle(document)} ${document.id}`,
                documentTitle(document),
                <DocumentIcon document={document} />,
                go('/$workspace/doc/$documentId', { documentId: document.id }),
              ),
            )}
          </CommandGroup>
          <CommandGroup heading="Channels">
            {channels
              .filter((channel) => channel.kind !== 'direct' && !channel.archivedAt)
              .map((channel) =>
                item(
                  `channel ${channel.name ?? ''} ${channel.id}`,
                  channelLabel(channel, viewer.id, () => ''),
                  <ChannelIcon channel={channel} />,
                  go('/$workspace/c/$channelId', { channelId: channel.id }),
                ),
              )}
          </CommandGroup>
          <CommandGroup heading="People">
            {members.list
              .filter((member) => member.userId !== viewer.id)
              .map((member) =>
                item(
                  `person ${member.name} ${member.userId}`,
                  `Message ${member.name}`,
                  <MemberAvatar member={member} className="size-4" />,
                  run(() =>
                    openDirect.mutate({ workspaceId: workspace.id, userIds: [member.userId] }),
                  ),
                ),
              )}
          </CommandGroup>
        </>
      )}
      <CommandGroup heading="Go to">
        {item('Go to inbox', 'Inbox', <InboxIcon />, go('/$workspace/inbox'))}
        {item('Go to my issues', 'My issues', <UserRoundIcon />, go('/$workspace/issues'))}
        {item('Go to projects', 'Projects', <HexagonIcon />, go('/$workspace/projects'))}
        {teams.map((team) =>
          item(
            `team ${team.name} ${team.key}`,
            team.name,
            <span
              aria-hidden
              className="size-4 shrink-0 rounded-[28%]"
              style={{ backgroundImage: avatarGradient(team.id) }}
            />,
            go('/$workspace/team/$teamKey', { teamKey: team.key }),
          ),
        )}
        {item('Settings', 'Settings', <SettingsIcon />, go('/$workspace/settings/general'))}
      </CommandGroup>
      <CommandGroup heading="Preferences">
        {item(
          'Keyboard shortcuts',
          'Keyboard shortcuts',
          <KeyboardIcon />,
          run(openShortcuts),
          '?',
        )}
        {item(
          'Light theme',
          'Switch to light theme',
          <SunIcon />,
          run(() => setTheme('light')),
        )}
        {item(
          'Dark theme',
          'Switch to dark theme',
          <MoonIcon />,
          run(() => setTheme('dark')),
        )}
        {item(
          'System theme',
          'Use system theme',
          <MonitorIcon />,
          run(() => setTheme('system')),
        )}
      </CommandGroup>
      {query && (
        <CommandGroup heading="Search">
          <CommandItem
            value={`search everywhere ${query}`}
            onSelect={run(
              () =>
                void navigate({
                  to: '/$workspace/search',
                  params: { workspace: workspace.slug },
                  search: { q: query },
                }),
            )}
          >
            <SearchIcon />
            <span className="truncate">Search messages and pages for “{query}”</span>
          </CommandItem>
        </CommandGroup>
      )}
    </>
  );

  const issuePage = current && currentTeam && (
    <CommandGroup heading={pageTitles[page as Exclude<Page, 'root'>]}>
      {page === 'status' &&
        currentTeam.statuses.map((status) =>
          item(
            `status ${status.name}`,
            status.name,
            <StatusIcon status={status} />,
            run(() => update(current, { statusId: status.id })),
          ),
        )}
      {page === 'priority' &&
        priorities.map((priority) =>
          item(
            `priority ${priority.label}`,
            priority.label,
            <PriorityIcon priority={priority.value} decorative />,
            run(() => update(current, { priority: priority.value })),
          ),
        )}
      {page === 'assignee' && (
        <>
          {item(
            'assignee none',
            'Unassigned',
            <UserRoundIcon />,
            run(() => update(current, { assigneeId: null })),
          )}
          {members.list.map((member) =>
            item(
              `assignee ${member.name} ${member.userId}`,
              member.name,
              <MemberAvatar member={member} className="size-4" />,
              run(() => update(current, { assigneeId: member.userId })),
            ),
          )}
        </>
      )}
    </CommandGroup>
  );

  return (
    <>
      <CommandDialog
        open={open}
        onOpenChange={show}
        title="Command menu"
        description={`Run a command or jump anywhere. ${modifierKey}K toggles it.`}
        className="sm:max-w-xl"
      >
        <Command onKeyDown={back}>
          {page !== 'root' && (
            <button
              type="button"
              onClick={() => setPage('root')}
              className="mx-2 mt-2 flex w-fit items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
            >
              <ArrowLeftIcon className="size-3" />
              {current?.identifier}
            </button>
          )}
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder={page === 'root' ? 'Type a command or search…' : pageTitles[page]}
          />
          <CommandList className="max-h-96">
            <CommandEmpty>No results</CommandEmpty>
            {page === 'root' ? rootPage : issuePage}
          </CommandList>
        </Command>
      </CommandDialog>
      <CreateChannelDialog
        workspaceId={workspace.id}
        open={creatingChannel}
        onOpenChange={setCreatingChannel}
        onCreated={(channel) =>
          void navigate({
            to: '/$workspace/c/$channelId',
            params: { workspace: workspace.slug, channelId: channel.id },
          })
        }
      />
    </>
  );
}
