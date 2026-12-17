import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Item, ItemContent, ItemDescription, ItemTitle } from '@opencompany/ui/components/item';
import { inviteLink, type Workspace } from '@/entities/workspace';
import { orpc, toastError } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { ConfirmButton } from './confirm-button.tsx';
import { RowActions, RowsState, SettingsSection } from './section.tsx';
import { SecretDialog } from './secret-dialog.tsx';

export function InvitationsSection({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const list = orpc.invitations.list.queryOptions({ input: { workspaceId: workspace.id } });
  const invitations = useQuery({ ...list, refetchOnMount: 'always' });
  const refresh = () => queryClient.invalidateQueries({ queryKey: list.queryKey });
  const create = useMutation(
    orpc.invitations.create.mutationOptions({
      onError: toastError,
      onSuccess: async ({ token }) => {
        setLink(inviteLink(token));
        await refresh();
      },
    }),
  );
  const revoke = useMutation(
    orpc.invitations.revoke.mutationOptions({ onSuccess: refresh, onError: toastError }),
  );

  return (
    <SettingsSection
      title="Invitations"
      description="Anyone with an invitation link can join once."
      action={
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="sm" loading={create.isPending} />}>
            Invite <ChevronDownIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => create.mutate({ workspaceId: workspace.id, role: 'member' })}
            >
              Invite a member
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => create.mutate({ workspaceId: workspace.id, role: 'admin' })}
            >
              Invite an admin
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      <RowsState
        query={invitations}
        count={invitations.data?.length ?? 0}
        empty="No open invitations."
      />
      {invitations.data?.map((invitation) => (
        <Item key={invitation.id} render={<li />}>
          <ItemContent>
            <ItemTitle className="capitalize">{invitation.role}</ItemTitle>
            <ItemDescription>Expires {formatDate(invitation.expiresAt)}</ItemDescription>
          </ItemContent>
          <RowActions>
            <ConfirmButton
              label="Revoke"
              title="Revoke this invitation?"
              description="The link will stop working."
              confirm="Revoke"
              onConfirm={() => revoke.mutateAsync({ invitationId: invitation.id })}
            />
          </RowActions>
        </Item>
      ))}
      <SecretDialog
        secret={link}
        title="Invitation link"
        description="Share this link. It is shown only once and works for one person."
        onClose={() => setLink(null)}
      />
    </SettingsSection>
  );
}
