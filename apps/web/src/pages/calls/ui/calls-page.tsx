import { useMutation, useQuery } from '@tanstack/react-query';
import { CopyIcon, HeadphonesIcon, LinkIcon, PlusIcon, Trash2Icon, UsersIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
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
  activeCallsQuery,
  callDuration,
  callLinksQuery,
  callLinkUrl,
  type Call,
  type CallLink,
} from '@/entities/call';
import type { Viewer } from '@/entities/session';
import { canManage, type Workspace } from '@/entities/workspace';
import { useCallSession, useCallTitle } from '@/features/call';
import { orpc, toastError } from '@/shared/api';
import { copyText, useDocumentTitle } from '@/shared/lib';
import { ActionsMenu, GroupHeading, Loading, LoadError, menuActions } from '@/shared/ui';
import { CreateAction, PageHeader } from '@/widgets/page-header';
import { CreateLinkDialog } from './create-link-dialog.tsx';

export function CallsPage({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  useDocumentTitle('Calls', workspace.name);
  const [creating, setCreating] = useState(false);
  const { data: active = [] } = useQuery(activeCallsQuery(workspace.id));
  const {
    data: links = [],
    isPending,
    isLoadingError,
    refetch,
  } = useQuery(callLinksQuery(workspace.id));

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
        ) : links.length === 0 ? (
          <Empty className={active.length > 0 ? 'py-16' : 'h-full'}>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LinkIcon />
              </EmptyMedia>
              <EmptyTitle>No call links yet</EmptyTitle>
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
          <section aria-label="Call links">
            <GroupHeading>Call links</GroupHeading>
            {links.map((link) => (
              <LinkRow key={link.id} link={link} workspace={workspace} viewer={viewer} />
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
        onClick={() => (inside ? session.setExpanded(true) : void session.join(call.id))}
      >
        {inside ? 'Open' : 'Join'}
      </Button>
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
  const enter = useMutation(
    orpc.callLinks.enter.mutationOptions({
      onSuccess: (call) => void session.join(call.id),
      onError: toastError,
    }),
  );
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
        disabled={enter.isPending || session.connecting}
        onClick={() => (inside ? session.setExpanded(true) : enter.mutate({ code: link.code }))}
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
