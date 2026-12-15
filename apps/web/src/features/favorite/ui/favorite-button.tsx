import { StarIcon } from 'lucide-react';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import type { FavoriteTarget } from '@/entities/favorite';
import { useFavorite } from '../model/use-favorite.ts';

export function FavoriteButton({
  workspaceId,
  target,
  className,
}: {
  workspaceId: string;
  target: FavoriteTarget;
  className?: string;
}) {
  const { favorite, toggle } = useFavorite(workspaceId, target);
  const label = favorite ? 'Remove from favorites' : 'Add to favorites';
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={favorite}
            onClick={toggle}
            className={cn('text-muted-foreground', className)}
          />
        }
      >
        <StarIcon className={cn(favorite && 'fill-highlight text-highlight')} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
