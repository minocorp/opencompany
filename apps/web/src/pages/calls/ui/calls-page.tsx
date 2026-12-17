import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CopyIcon,
  HeadphonesIcon,
  LinkIcon,
  PhoneMissedIcon,
  PhoneOutgoingIcon,
  PlusIcon,
  Trash2Icon,
  UsersIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@opencompany/ui/components/badge';
import { Button } from '@opencompany/ui/components/button';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { cn } from '@opencompany/ui/lib/utils';
import {
  activeCallsQuery,
  callDuration,
  callLinksQuery,
  callLinkUrl,
  callOutcome,
  recentCallsQuery,
  type Call,
  type CallLink,
} from '@/entities/call';
import { channelsQuery, useOpenChannel } from '@/entities/channel';
import type { Viewer } from '@/entities/session';
import { canManage, type Workspace } from '@/entities/workspace';
import { useCallSession, useCallTitle } from '@/features/call';
import { orpc, toastError } from '@/shared/api';
import { copyText, formatRelative, useDocumentTitle } from '@/shared/lib';
import { ActionsMenu, GroupHeading, Loading, LoadError, menuActions } from '@/shared/ui';
import { CreateAction, PageHeader } from '@/widgets/page-header';
import { CreateLinkDialog } from './create-link-dialog.tsx';

export function CallsPage({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  useDocumentTitle('Calls', workspace.name);
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Calls">
        <CreateAction label="New call link" onClick={() => setCreating(true)} />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <CallsBody workspace={workspace} viewer={viewer} onCreate={() => setCreating(true)} />
      </div>
      <CreateLinkDialog workspaceId={workspace.id} open={creating} onOpenChange={setCreating} />
    </div>
  );
}

/** Every list is loaded before any is shown, so a list that is still coming never reads as empty. */
function CallsBody({
  workspace,
  viewer,
  onCreate,
}: {
  workspace: Workspace;
  viewer: Viewer;
  onCreate: () => void;
}) {
  const activeQuery = useQuery(activeCallsQuery(workspace.id));
  const recentQuery = useQuery(recentCallsQuery(workspace.id));
  const linksQuery = useQuery(callLinksQuery(workspace.id));
  const queries = [activeQuery, recentQuery, linksQuery];

  if (queries.some((query) => query.isLoadingError))
    return (
      <LoadError
        onRetry={() => {
          for (const query of queries) if (query.isLoadingError) void query.refetch();
        }}
      />
    );
  if (queries.some((query) => query.isPending)) return <Loading />;

  const active = activeQuery.data ?? [];
  const recent = recentQuery.data ?? [];
  const links = linksQuery.data ?? [];
  if (active.length === 0 && recent.length === 0 && links.length === 0)
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HeadphonesIcon />
          </EmptyMedia>
          <EmptyTitle>No calls yet</EmptyTitle>
          <EmptyDescription>
            Start quick calls from any channel or conversation. For meetings, make a link and put it
            in the calendar invite.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" onClick={onCreate}>
            <PlusIcon /> New call link
          </Button>
        </EmptyContent>
      </Empty>
    );

  return (
    <>
      {active.length > 0 && (
        <section aria-label="Happening now">
          <GroupHeading count={active.length}>Happening now</GroupHeading>
          <ItemGroup>
            {active.map((call) => (
              <ActiveRow key={call.id} call={call} workspace={workspace} viewer={viewer} />
            ))}
          </ItemGroup>
        </section>
      )}
      {links.length > 0 && (
        <section aria-label="Call links">
          <GroupHeading count={links.length}>Call links</GroupHeading>
          <ItemGroup>
            {links.map((link) => (
              <LinkRow key={link.id} link={link} workspace={workspace} viewer={viewer} />
            ))}
          </ItemGroup>
        </section>
      )}
      {recent.length > 0 && (
        <section aria-label="Recent">
          <GroupHeading count={recent.length}>Recent</GroupHeading>
          <ItemGroup>
            {recent.map((call) => (
              <RecentRow key={call.id} call={call} workspace={workspace} viewer={viewer} />
            ))}
          </ItemGroup>
        </section>
      )}
    </>
  );
}

function useNow(interval: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}

/** What a row says on the right; on a phone there is only room for the title. */
function Detail({ className, children }: { className?: string; children: string }) {
  return (
    <span
      className={cn(
        'shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums max-sm:hidden',
        className,
      )}
    >
      {children}
    </span>
  );
}

function ActiveRow({
  call,
  workspace,
  viewer,
}: {
  call: Call;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const session = useCallSession();
  const title = useCallTitle(call, workspace.id, viewer.id);
  const now = useNow(30_000);
  const present = call.participants.filter(({ present }) => present).length;
  const inside = session.callId === call.id;
  return (
    <Item render={<li />}>
      <ItemMedia variant="icon">
        <HeadphonesIcon className="text-success" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{title}</ItemTitle>
      </ItemContent>
      <Detail>
        {`${present === 0 ? 'Ending soon' : `${present} in call`} · ${callDuration(call.startedAt, now)}`}
      </Detail>
      <Button
        size="xs"
        variant={inside ? 'secondary' : 'success'}
        loading={session.connecting}
        onClick={() => void session.join(call.id)}
      >
        {inside ? 'Open' : 'Join'}
      </Button>
    </Item>
  );
}

function RecentIcon({
  outcome,
  linked,
}: {
  outcome: ReturnType<typeof callOutcome>;
  linked: boolean;
}) {
  if (outcome === 'missed') return <PhoneMissedIcon className="text-destructive" />;
  if (outcome === 'unanswered') return <PhoneOutgoingIcon />;
  return linked ? <LinkIcon /> : <HeadphonesIcon />;
}

function recentDetail(outcome: ReturnType<typeof callOutcome>, call: Call) {
  if (outcome === 'missed') return 'Missed';
  if (outcome === 'unanswered') return 'No answer';
  const people = call.participants.length;
  return `${callDuration(call.startedAt, call.endedAt)} · ${people} ${people === 1 ? 'person' : 'people'}`;
}

/** A call that's over: where it was, how it went, and a way back to its conversation. */
function RecentRow({
  call,
  workspace,
  viewer,
}: {
  call: Call;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const session = useCallSession();
  const openChannel = useOpenChannel(workspace.slug);
  const { data: channels = [] } = useQuery(channelsQuery(workspace.id));
  const title = useCallTitle(call, workspace.id, viewer.id);
  const channel = channels.find(({ id }) => id === call.channelId);
  const direct = channel?.kind === 'direct';
  const outcome = callOutcome(
    { ...call, live: false, joinedIds: call.participants.map(({ userId }) => userId), direct },
    viewer.id,
  );
  const missed = outcome === 'missed';

  return (
    <Item render={<li />}>
      <ItemMedia variant="icon">
        <RecentIcon outcome={outcome} linked={call.linkId !== null} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="flex">
          {channel ? (
            <button
              type="button"
              className="min-w-0 cursor-pointer truncate text-left hover:underline"
              onClick={() =>
                void openChannel(
                  channel.id,
                  call.cardMessageId ? { message: call.cardMessageId } : {},
                )
              }
            >
              {title}
            </button>
          ) : (
            <span className="truncate">{title}</span>
          )}
        </ItemTitle>
      </ItemContent>
      <Detail className={cn(missed && 'text-destructive')}>
        {`${recentDetail(outcome, call)} · ${formatRelative(call.startedAt)}`}
      </Detail>
      {direct && (
        <Button
          size="xs"
          variant="outline"
          loading={session.connecting}
          onClick={() => void session.start(channel.id)}
        >
          Call
        </Button>
      )}
    </Item>
  );
}

function linkAction(inside: boolean, live: boolean) {
  if (inside) return { label: 'Open', variant: 'secondary' } as const;
  if (live) return { label: 'Join', variant: 'success' } as const;
  return { label: 'Start', variant: 'outline' } as const;
}

function LinkRow({
  link,
  workspace,
  viewer,
}: {
  link: CallLink;
  workspace: Workspace;
  viewer: Viewer;
}) {
  const session = useCallSession();
  const update = useMutation(orpc.callLinks.update.mutationOptions({ onError: toastError }));
  const remove = useMutation(orpc.callLinks.delete.mutationOptions({ onError: toastError }));
  const [retiring, setRetiring] = useState(false);
  const manageable = canManage(workspace, link.createdBy, viewer.id);
  const actions = menuActions(
    manageable && {
      label: link.guestsAllowed ? 'Restrict to members' : 'Let guests ask to join',
      icon: UsersIcon,
      onSelect: () => update.mutate({ linkId: link.id, guestsAllowed: !link.guestsAllowed }),
    },
    manageable && {
      label: 'Retire link',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => setRetiring(true),
    },
  );
  const inside = link.activeCallId !== null && session.callId === link.activeCallId;
  const action = linkAction(inside, link.activeCallId !== null);

  return (
    <Item render={<li />}>
      <ItemMedia variant="icon">
        <LinkIcon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="flex items-baseline gap-2">
          <span className="truncate">{link.title}</span>
          <span className="shrink-0 font-mono text-xs font-normal text-muted-foreground">
            {link.code}
          </span>
        </ItemTitle>
      </ItemContent>
      {link.activeCallId && (
        <Badge variant="success" size="sm">
          Live
        </Badge>
      )}
      {!link.guestsAllowed && <Detail>Members only</Detail>}
      <ItemActions>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Copy link"
          onClick={() => void copyText(callLinkUrl(link.code), 'Link copied')}
        >
          <CopyIcon />
        </Button>
        <Button
          size="xs"
          variant={action.variant}
          loading={session.connecting}
          onClick={() => void (inside ? session.setExpanded(true) : session.enter(link.code))}
        >
          {action.label}
        </Button>
        {actions.length > 0 && (
          <ActionsMenu label="Link options" size="icon-xs" actions={actions} />
        )}
      </ItemActions>
      <ConfirmDialog
        open={retiring}
        onOpenChange={setRetiring}
        title={`Retire ${link.title}?`}
        description="The link stops working, and anyone waiting to be let in is turned away."
        confirm="Retire"
        onConfirm={() => remove.mutateAsync({ linkId: link.id })}
      />
    </Item>
  );
}
