import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CopyIcon,
  EllipsisIcon,
  HeadphonesIcon,
  LinkIcon,
  PlusIcon,
  Trash2Icon,
  UsersIcon,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import {
  activeCallsQuery,
  callDuration,
  callLinksQuery,
  callLinkUrl,
  type Call,
  type CallLink,
} from '@/entities/call';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { useCallSession, useCallTitle } from '@/features/call';
import { errorMessage, orpc } from '@/shared/api';
import { copyText, useDocumentTitle } from '@/shared/lib';
import { DropdownMenuActions, menuActions } from '@/shared/ui';
import { PageHeader } from '@/widgets/page-header';
import { CreateLinkDialog } from './create-link-dialog.tsx';

export function CallsPage({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  useDocumentTitle('Calls', workspace.name);
  const [creating, setCreating] = useState(false);
  const { data: active = [] } = useQuery(activeCallsQuery(workspace.id));
  const { data: links = [], isPending } = useQuery(callLinksQuery(workspace.id));

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Calls">
        <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
          <PlusIcon /> New call link
        </Button>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {active.length > 0 && (
          <section aria-label="Happening now">
            <h2 className="sticky top-0 z-10 flex h-9 items-center border-b bg-muted/60 px-4 text-sm font-medium backdrop-blur">
              Happening now
            </h2>
            {active.map((call) => (
              <ActiveRow key={call.id} call={call} workspace={workspace} viewer={viewer} />
            ))}
          </section>
        )}
        {isPending ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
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
            <h2 className="sticky top-0 z-10 flex h-9 items-center border-b bg-muted/60 px-4 text-sm font-medium backdrop-blur">
              Call links
            </h2>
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
  const present = call.participants.filter(({ present }) => present).length;
  const inside = session.callId === call.id;
  return (
    <div className="flex h-12 items-center gap-3 border-b px-4 text-sm">
      <HeadphonesIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
      <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {present === 0 ? 'Ending soon' : `${present} in call`} ·{' '}
        {callDuration(call.startedAt, null)}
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
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );
  const update = useMutation(
    orpc.callLinks.update.mutationOptions({ onError: (error) => toast.error(errorMessage(error)) }),
  );
  const remove = useMutation(
    orpc.callLinks.delete.mutationOptions({ onError: (error) => toast.error(errorMessage(error)) }),
  );
  const canManage = link.createdBy === viewer.id || workspace.role !== 'member';
  const actions = menuActions(
    canManage && {
      label: link.guestsAllowed ? 'Members only' : 'Let guests ask to join',
      icon: UsersIcon,
      onSelect: () => update.mutate({ linkId: link.id, guestsAllowed: !link.guestsAllowed }),
    },
    canManage && {
      label: 'Retire link',
      icon: Trash2Icon,
      destructive: true,
      onSelect: () => remove.mutate({ linkId: link.id }),
    },
  );
  const inside = link.activeCallId !== null && session.callId === link.activeCallId;

  return (
    <div className="flex h-12 items-center gap-3 border-b px-4 text-sm">
      <LinkIcon className="size-4 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{link.title}</span>
        <span className="ml-2 font-mono text-xs text-muted-foreground">{link.code}</span>
      </span>
      {link.activeCallId && (
        <span className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
          <span className="size-1.5 rounded-full bg-emerald-500" /> Live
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
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button size="icon-xs" variant="ghost" aria-label="Link options" />}
          >
            <EllipsisIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-48">
            <DropdownMenuActions actions={actions} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
