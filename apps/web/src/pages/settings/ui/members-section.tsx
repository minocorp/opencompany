import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from '@opencompany/ui/components/dropdown-menu';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@opencompany/ui/components/item';
import {
  BotBadge,
  MemberAvatar,
  membersQuery,
  StatusEmoji,
  useMembers,
  useOnline,
  type Member,
} from '@/entities/member';
import type { Viewer } from '@/entities/session';
import { isManager, workspacesQuery, type Workspace } from '@/entities/workspace';
import { orpc, toastError } from '@/shared/api';
import { ActionsMenu } from '@/shared/ui';
import { ConfirmButton } from './confirm-button.tsx';
import { SettingsSection } from './section.tsx';

const roles = ['owner', 'admin', 'member'] as const;

export function MembersSection({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const members = useMembers(workspace.id);
  const online = useOnline(workspace.id);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: membersQuery(workspace.id).queryKey });
  const updateRole = useMutation(
    orpc.members.updateRole.mutationOptions({ onSuccess: refresh, onError: toastError }),
  );
  const remove = useMutation(
    orpc.members.remove.mutationOptions({ onSuccess: refresh, onError: toastError }),
  );
  const leave = useMutation(
    orpc.members.leave.mutationOptions({
      onError: toastError,
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey });
        await navigate({ to: '/' });
      },
    }),
  );
  const manager = isManager(workspace);
  const [removing, setRemoving] = useState<Member | null>(null);

  const actions = (member: Member) => {
    if (member.userId === viewer.id) {
      return viewer.kind === 'human' ? (
        <ConfirmButton
          label="Leave"
          title={`Leave ${workspace.name}?`}
          description="You will lose access until someone invites you again."
          confirm="Leave workspace"
          onConfirm={() => leave.mutate({ workspaceId: workspace.id })}
        />
      ) : null;
    }
    if (!manager) return null;
    return (
      <ActionsMenu label={`Manage ${member.name}`} className="min-w-40">
        {member.kind === 'human' && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel>Role</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={member.role}
                onValueChange={(role: Member['role']) =>
                  updateRole.mutate({ workspaceId: workspace.id, userId: member.userId, role })
                }
              >
                {roles.map((role) => (
                  <DropdownMenuRadioItem key={role} value={role} className="capitalize">
                    {role}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem variant="destructive" onClick={() => setRemoving(member)}>
          Remove from workspace
        </DropdownMenuItem>
      </ActionsMenu>
    );
  };

  return (
    <SettingsSection title="Current members" description="People and bots in this workspace.">
      {members.list.map((member) => (
        <Item key={member.userId} size="sm">
          <MemberAvatar member={member} online={online.has(member.userId)} className="size-8" />
          <ItemContent>
            <ItemTitle>
              {member.name}
              <StatusEmoji status={member.status} />
              {member.kind === 'bot' && <BotBadge />}
            </ItemTitle>
            {member.email && <ItemDescription>{member.email}</ItemDescription>}
          </ItemContent>
          <ItemActions>
            <span className="text-sm text-muted-foreground capitalize">{member.role}</span>
            {actions(member)}
          </ItemActions>
        </Item>
      ))}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.name ?? 'member'} from ${workspace.name}?`}
        description="They lose access to the workspace until someone invites them again."
        confirm="Remove"
        onConfirm={() =>
          removing && remove.mutate({ workspaceId: workspace.id, userId: removing.userId })
        }
      />
    </SettingsSection>
  );
}
