import { useNavigate } from '@tanstack/react-router';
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
import type { Workspace } from '@/entities/workspace';
import { CreateChannelDialog } from '@/features/create-channel';
import { useDocumentTitle } from '@/shared/lib';

export function WorkspaceHomePage({ workspace }: { workspace: Workspace }) {
  useDocumentTitle(workspace.name);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <Empty className="h-full">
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
      <CreateChannelDialog
        workspaceId={workspace.id}
        open={open}
        onOpenChange={setOpen}
        onCreated={(channel) =>
          void navigate({
            to: '/$workspace/c/$channelId',
            params: { workspace: workspace.slug, channelId: channel.id },
          })
        }
      />
    </Empty>
  );
}
