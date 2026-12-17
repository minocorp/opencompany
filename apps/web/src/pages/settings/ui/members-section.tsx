import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { LogOutIcon } from 'lucide-react';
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
  ItemMedia,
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
import { ActionsMenu, menuActions } from '@/shared/ui';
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
  const [leaving, setLeaving] = useState(false);

  const actions = (member: Member) => {
    if (member.userId === viewer.id) {
      return viewer.kind === 'human' ? (
        <ActionsMenu
          label="Manage your membership"
          actions={menuActions({
            label: 'Leave workspace',
            icon: LogOutIcon,
            destructive: true,
            onSelect: () => setLeaving(true),
          })}
        />
      ) : null;
    }
    if (!manager) return null;
    return (
      <ActionsMenu label={`Manage ${member.name}`}>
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
        <Item key={member.userId} render={<li />}>
          <ItemMedia>
            <MemberAvatar member={member} online={online.has(member.userId)} size="xs" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="flex items-center gap-1.5">
              <span className="truncate">{member.name}</span>
              <StatusEmoji status={member.status} />
              {member.kind === 'bot' && <BotBadge />}
            </ItemTitle>
            {member.email && <ItemDescription>{member.email}</ItemDescription>}
          </ItemContent>
          {/* A fixed role column and action slot keep both lined up from row to row. */}
          <ItemActions className="-mr-1.5 gap-3">
            <span className="w-16 text-sm text-muted-foreground capitalize">{member.role}</span>
            <div className="flex size-7 justify-center">{actions(member)}</div>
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
          removing && remove.mutateAsync({ workspaceId: workspace.id, userId: removing.userId })
        }
      />
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title={`Leave ${workspace.name}?`}
        description="You will lose access until someone invites you again."
        confirm="Leave workspace"
        onConfirm={() => leave.mutateAsync({ workspaceId: workspace.id })}
      />
    </SettingsSection>
  );
}
