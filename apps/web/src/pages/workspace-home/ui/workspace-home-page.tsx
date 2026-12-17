import { HashIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { useOpenChannel } from '@/entities/channel';
import type { Workspace } from '@/entities/workspace';
import { CreateChannelDialog } from '@/features/create-channel';
import { useDocumentTitle } from '@/shared/lib';
import { PageHeader } from '@/widgets/page-header';

export function WorkspaceHomePage({ workspace }: { workspace: Workspace }) {
  useDocumentTitle(workspace.name);
  const openChannel = useOpenChannel(workspace.slug);
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader title={workspace.name} />
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HashIcon />
          </EmptyMedia>
          <EmptyTitle>Welcome to {workspace.name}</EmptyTitle>
          <EmptyDescription>Start with a channel for the team to talk in.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => setOpen(true)}>Create a channel</Button>
        </EmptyContent>
      </Empty>
      <CreateChannelDialog
        workspaceId={workspace.id}
        open={open}
        onOpenChange={setOpen}
        onCreated={(channel) => void openChannel(channel.id)}
      />
    </>
  );
}
