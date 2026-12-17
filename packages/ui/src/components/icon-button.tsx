import type { ComponentProps, ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';

/**
 * A button that shows only an icon. `label` names it for screen readers and in its tooltip;
 * `tooltip` replaces the tooltip when it says more, such as a shortcut.
 */
function IconButton({
  label,
  tooltip = label,
  side,
  size = 'icon-sm',
  variant = 'ghost',
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, 'aria-label' | 'size'> & {
  label: string;
  tooltip?: ReactNode;
  side?: ComponentProps<typeof TooltipContent>['side'];
  size?: 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg';
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button size={size} variant={variant} aria-label={label} {...props} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side={side}>{tooltip}</TooltipContent>
    </Tooltip>
  );
}

export { IconButton };
