import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { EllipsisIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@opencompany/ui/components/badge';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@opencompany/ui/components/item';
import {
  MemberAvatar,
  membersQuery,
  StatusEmoji,
  useMembers,
  useOnline,
  type Member,
} from '@/entities/member';
import type { Viewer } from '@/entities/session';
import { workspacesQuery, type Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { ConfirmButton } from './confirm-button.tsx';
import { Section } from './section.tsx';

const roles = ['owner', 'admin', 'member'] as const;

export function MembersSection({ workspace, viewer }: { workspace: Workspace; viewer: Viewer }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const members = useMembers(workspace.id);
  const online = useOnline(workspace.id);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: membersQuery(workspace.id).queryKey });
  const onError = (error: unknown) => toast.error(errorMessage(error));
  const updateRole = useMutation(
    orpc.members.updateRole.mutationOptions({ onSuccess: refresh, onError }),
  );
  const remove = useMutation(orpc.members.remove.mutationOptions({ onSuccess: refresh, onError }));
  const leave = useMutation(
    orpc.members.leave.mutationOptions({
      onError,
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey });
        await navigate({ to: '/' });
      },
    }),
  );
  const manager = workspace.role !== 'member';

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
    const target = { workspaceId: workspace.id, userId: member.userId };
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button size="icon-sm" variant="ghost" aria-label={`Manage ${member.name}`} />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          {member.kind === 'human' && (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel>Role</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={member.role}
                  onValueChange={(role: Member['role']) => updateRole.mutate({ ...target, role })}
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
          <DropdownMenuItem variant="destructive" onClick={() => remove.mutate(target)}>
            Remove from workspace
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <Section title="Current members" description="People and bots in this workspace.">
      {members.list.map((member) => (
        <Item key={member.userId} size="sm">
          <MemberAvatar member={member} online={online.has(member.userId)} className="size-8" />
          <ItemContent>
            <ItemTitle>
              {member.name}
              <StatusEmoji status={member.status} />
              {member.kind === 'bot' && <Badge variant="secondary">Bot</Badge>}
            </ItemTitle>
            {member.email && <ItemDescription>{member.email}</ItemDescription>}
          </ItemContent>
          <ItemActions>
            <span className="text-sm text-muted-foreground capitalize">{member.role}</span>
            {actions(member)}
          </ItemActions>
        </Item>
      ))}
    </Section>
  );
}
