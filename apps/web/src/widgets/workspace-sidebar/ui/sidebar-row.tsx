import type { ComponentProps, CSSProperties, ReactElement, ReactNode } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '@opencompany/ui/components/context-menu';
import { SidebarMenuButton, SidebarMenuItem } from '@opencompany/ui/components/sidebar';
import { cn } from '@opencompany/ui/lib/utils';
import { ContextMenuActions, type MenuAction } from '@/shared/ui';

/**
 * A link row of the sidebar with its context menu. `itemProps` carries drag handles onto the
 * `li`; `after` holds what sits beside the link (a badge, a hover action); `dialogs` are the
 * ones the menu actions open.
 */
export function SidebarRow({
  itemProps,
  active,
  link,
  onNavigate,
  actions,
  dialogs,
  after,
  className,
  style,
  children,
}: {
  itemProps?: ComponentProps<'li'> | undefined;
  active: boolean;
  link: ReactElement;
  onNavigate: () => void;
  actions: MenuAction[];
  dialogs?: ReactNode;
  after?: ReactNode;
  className?: string | undefined;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<SidebarMenuItem {...itemProps} />}>
        <SidebarMenuButton
          isActive={active}
          render={link}
          onClick={onNavigate}
          className={cn('in-data-popup-open:bg-sidebar-accent', className)}
          {...(style && { style })}
        >
          {children}
        </SidebarMenuButton>
        {after}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuActions actions={actions} />
      </ContextMenuContent>
      {dialogs}
    </ContextMenu>
  );
}
