import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@opencompany/ui/components/button';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { useState } from 'react';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { formatDate } from '@/shared/lib';
import { ConfirmButton } from './confirm-button.tsx';
import { Section } from './section.tsx';
import { SecretDialog } from './secret-dialog.tsx';

export function InvitationsSection({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const list = orpc.invitations.list.queryOptions({ input: { workspaceId: workspace.id } });
  const { data: invitations = [] } = useQuery(list);
  const refresh = () => queryClient.invalidateQueries({ queryKey: list.queryKey });
  const onError = (error: unknown) => toast.error(errorMessage(error));
  const create = useMutation(
    orpc.invitations.create.mutationOptions({
      onError,
      onSuccess: async ({ token }) => {
        setLink(`${location.origin}/invite/${token}`);
        await refresh();
      },
    }),
  );
  const revoke = useMutation(
    orpc.invitations.revoke.mutationOptions({ onSuccess: refresh, onError }),
  );

  return (
    <Section
      title="Invitations"
      description="Anyone with an invitation link can join once."
      action={
        <div className="flex gap-2">
          {(['member', 'admin'] as const).map((role) => (
            <Button
              key={role}
              size="sm"
              variant={role === 'member' ? 'default' : 'outline'}
              disabled={create.isPending}
              onClick={() => create.mutate({ workspaceId: workspace.id, role })}
            >
              Invite {role === 'member' ? 'a member' : 'an admin'}
            </Button>
          ))}
        </div>
      }
    >
      {invitations.length === 0 && (
        <p className="p-4 text-sm text-muted-foreground">No open invitations.</p>
      )}
      {invitations.map((invitation) => (
        <Item key={invitation.id} size="sm">
          <ItemContent>
            <ItemTitle className="capitalize">{invitation.role}</ItemTitle>
            <ItemDescription>Expires {formatDate(invitation.expiresAt)}</ItemDescription>
          </ItemContent>
          <ItemActions>
            <ConfirmButton
              label="Revoke"
              title="Revoke this invitation?"
              description="The link will stop working."
              confirm="Revoke"
              onConfirm={() => revoke.mutate({ invitationId: invitation.id })}
            />
          </ItemActions>
        </Item>
      ))}
      <SecretDialog
        secret={link}
        title="Invitation link"
        description="Share this link. It is shown only once and works for one person."
        onClose={() => setLink(null)}
      />
    </Section>
  );
}
