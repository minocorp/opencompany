import { ChevronRightIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@opencompany/ui/components/sidebar';
import { cn } from '@opencompany/ui/lib/utils';

/** A collapsible group of rows. Its `action` and chevron show on hover, and always on touch. */
export function SidebarSection({
  label,
  collapsed,
  onToggle,
  action,
  peek,
  groupProps,
  labelProps,
  children,
}: {
  label: string;
  collapsed: boolean;
  onToggle: () => void;
  action?: ReactNode;
  peek?: ReactNode;
  groupProps?: ComponentProps<'div'>;
  labelProps?: ComponentProps<'button'>;
  children: ReactNode;
}) {
  const content = collapsed ? peek : children;
  return (
    <SidebarGroup {...groupProps} className={cn('group/section py-1', groupProps?.className)}>
      <div className="flex items-center gap-1">
        <SidebarGroupLabel
          render={
            <button
              type="button"
              aria-label={collapsed ? `Show ${label}` : `Hide ${label}`}
              {...labelProps}
            />
          }
          aria-expanded={!collapsed}
          onClick={onToggle}
          className="h-7 min-w-0 flex-1 gap-1 hover:text-sidebar-foreground"
        >
          <span className="truncate">{label}</span>
          <ChevronRightIcon
            className={cn(
              'size-3! shrink-0 transition group-hover/section:opacity-100 pointer-fine:opacity-0',
              !collapsed && 'rotate-90',
            )}
          />
        </SidebarGroupLabel>
        {action && (
          <div className="mr-1 flex transition group-hover/section:opacity-100 focus-within:opacity-100 has-[[data-popup-open]]:opacity-100 pointer-fine:opacity-0">
            {action}
          </div>
        )}
      </div>
      {content && (
        <SidebarGroupContent>
          <SidebarMenu>{content}</SidebarMenu>
        </SidebarGroupContent>
      )}
    </SidebarGroup>
  );
}

/** What a section shows while it has nothing yet: the way to add the first. */
export function EmptyRow({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton className="text-sidebar-foreground/70" onClick={onClick}>
        {children}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
