import type { ComponentProps, ReactNode } from 'react';
import { IconButton } from '@opencompany/ui/components/icon-button';
import { cn } from '@opencompany/ui/lib/utils';

/**
 * The one ghost icon button of the sidebar: 28px in the header, `icon-xs` beside a section label.
 * Pass `render` (with `nativeButton={false}`) to make it a link, or `shortcut` to show a key.
 */
export function SidebarIconButton({
  label,
  shortcut,
  className,
  ...props
}: Omit<ComponentProps<typeof IconButton>, 'variant' | 'tooltip'> & {
  shortcut?: ReactNode;
}) {
  return (
    <IconButton
      type="button"
      label={label}
      tooltip={
        <>
          {label}
          {shortcut}
        </>
      }
      className={cn(
        'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground',
        className,
      )}
      {...props}
    />
  );
}
