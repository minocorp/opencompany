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
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';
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
  const { data: active = [] } = useQuery(activeCallsQuery(workspace.id));
  const { data: recent = [] } = useQuery(recentCallsQuery(workspace.id));
  const {
    data: links = [],
    isPending,
    isLoadingError,
    refetch,
  } = useQuery(callLinksQuery(workspace.id));
  const empty = active.length === 0 && recent.length === 0 && links.length === 0;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Calls">
        <CreateAction label="New call link" onClick={() => setCreating(true)} />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {active.length > 0 && (
          <section aria-label="Happening now">
            <GroupHeading>Happening now</GroupHeading>
            {active.map((call) => (
              <ActiveRow key={call.id} call={call} workspace={workspace} viewer={viewer} />
            ))}
          </section>
        )}
        {isPending ? (
          <Loading className="h-40" />
        ) : isLoadingError ? (
          <LoadError
            className={active.length > 0 ? 'py-16' : 'h-full'}
            onRetry={() => void refetch()}
          />
        ) : empty ? (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <HeadphonesIcon />
              </EmptyMedia>
              <EmptyTitle>No calls yet</EmptyTitle>
              <EmptyDescription>
                Start quick calls from any channel or conversation. For meetings, make a link and
                put it in the calendar invite.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm" onClick={() => setCreating(true)}>
                <PlusIcon /> New call link
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          links.length > 0 && (
            <section aria-label="Call links">
              <GroupHeading>Call links</GroupHeading>
              {links.map((link) => (
                <LinkRow key={link.id} link={link} workspace={workspace} viewer={viewer} />
              ))}
            </section>
          )
        )}
        {recent.length > 0 && (
          <section aria-label="Recent">
            <GroupHeading>Recent</GroupHeading>
            {recent.map((call) => (
              <RecentRow key={call.id} call={call} workspace={workspace} viewer={viewer} />
            ))}
          </section>
        )}
      </div>
      <CreateLinkDialog workspaceId={workspace.id} open={creating} onOpenChange={setCreating} />
    </div>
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
    <div className="flex h-10 items-center gap-3 px-4 text-sm">
      <HeadphonesIcon className="size-4 text-success" />
      <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {present === 0 ? 'Ending soon' : `${present} in call`} · {callDuration(call.startedAt, now)}
      </span>
      <Button
        size="xs"
        variant={inside ? 'secondary' : 'default'}
        disabled={session.connecting}
        onClick={() => void session.join(call.id)}
      >
        {inside ? 'Open' : 'Join'}
      </Button>
    </div>
  );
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
  const people = call.participants.length;
  const detail =
    outcome === 'missed'
      ? 'Missed'
      : outcome === 'unanswered'
        ? 'No answer'
        : `${callDuration(call.startedAt, call.endedAt)} · ${people} ${people === 1 ? 'person' : 'people'}`;
  const Icon =
    outcome === 'missed'
      ? PhoneMissedIcon
      : outcome === 'unanswered'
        ? PhoneOutgoingIcon
        : call.linkId
          ? LinkIcon
          : HeadphonesIcon;

  return (
    <div className="flex h-10 items-center gap-3 px-4 text-sm">
      <Icon
        className={cn(
          'size-4',
          outcome === 'missed' ? 'text-destructive' : 'text-muted-foreground',
        )}
      />
      {channel ? (
        <button
          type="button"
          className="min-w-0 flex-1 cursor-pointer truncate text-left font-medium hover:underline"
          onClick={() =>
            void openChannel(channel.id, call.cardMessageId ? { message: call.cardMessageId } : {})
          }
        >
          {title}
        </button>
      ) : (
        <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
      )}
      <span
        className={cn(
          'text-xs tabular-nums',
          outcome === 'missed' ? 'text-destructive' : 'text-muted-foreground',
        )}
      >
        {detail} · {formatRelative(call.startedAt)}
      </span>
      {direct && (
        <Button
          size="xs"
          variant="outline"
          disabled={session.connecting}
          onClick={() => void session.start(channel.id)}
        >
          Call
        </Button>
      )}
    </div>
  );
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
      label: link.guestsAllowed ? 'Members only' : 'Let guests ask to join',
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

  return (
    <div className="flex h-10 items-center gap-3 px-4 text-sm">
      <LinkIcon className="size-4 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{link.title}</span>
        <span className="ml-2 font-mono text-xs text-muted-foreground">{link.code}</span>
      </span>
      {link.activeCallId && (
        <span className="flex items-center gap-1.5 text-xs text-success">
          <span className="size-1.5 rounded-full bg-success" /> Live
        </span>
      )}
      {!link.guestsAllowed && <span className="text-xs text-muted-foreground">Members only</span>}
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
        variant={inside ? 'secondary' : 'outline'}
        disabled={session.connecting}
        onClick={() => void (inside ? session.setExpanded(true) : session.enter(link.code))}
      >
        {inside ? 'Open' : link.activeCallId ? 'Join' : 'Start'}
      </Button>
      {actions.length > 0 && (
        <ActionsMenu label="Link options" size="icon-xs" className="min-w-48" actions={actions} />
      )}
      <ConfirmDialog
        open={retiring}
        onOpenChange={setRetiring}
        title={`Retire ${link.title}?`}
        description="The link stops working, and anyone waiting to be let in is turned away."
        confirm="Retire"
        onConfirm={() => remove.mutate({ linkId: link.id })}
      />
    </div>
  );
}
