import { BotIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import type { Call } from '@/entities/call';
import { MemberAvatar, useMembers } from '@/entities/member';
import { useInviteBot } from '../model/bot-seats.ts';

export function InviteBotButton({ call }: { call: Call }) {
  const members = useMembers(call.workspaceId);
  const invite = useInviteBot(call.id);
  const seated = new Set(call.bots.map(({ botId }) => botId));
  const bots = members.list.filter(({ kind, userId }) => kind === 'bot' && !seated.has(userId));
  if (bots.length === 0) return null;
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={<Button size="icon-sm" variant="ghost" aria-label="Add a bot" />}
            />
          }
        >
          <BotIcon />
        </TooltipTrigger>
        <TooltipContent>Add a bot</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Add a bot to the call</DropdownMenuLabel>
          {bots.map((bot) => (
            <DropdownMenuItem
              key={bot.userId}
              disabled={invite.isPending}
              onClick={() => invite.mutate({ botId: bot.userId, name: bot.name })}
            >
              <MemberAvatar member={bot} size="xs" />
              {bot.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          Bots in the call can hear everyone until someone turns listening off.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
