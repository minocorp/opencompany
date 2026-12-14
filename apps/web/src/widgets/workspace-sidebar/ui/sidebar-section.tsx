import { ChevronRightIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@opencompany/ui/components/sidebar';
import { cn } from '@opencompany/ui/lib/utils';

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
      <div className="flex items-center">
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
              'size-3! shrink-0 opacity-0 transition group-hover/section:opacity-100',
              !collapsed && 'rotate-90',
            )}
          />
        </SidebarGroupLabel>
        {action && (
          <div className="flex opacity-0 transition group-hover/section:opacity-100 focus-within:opacity-100 has-[[data-popup-open]]:opacity-100">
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

export function SectionAction({
  label,
  onClick,
  children,
  ...props
}: {
  label: string;
  onClick?: () => void;
  children?: ReactNode;
} & Record<string, unknown>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="mr-1 flex size-5 items-center justify-center rounded-md text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground [&>svg]:size-4"
      {...props}
    >
      {children}
    </button>
  );
}
