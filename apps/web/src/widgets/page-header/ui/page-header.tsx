import type { ReactNode } from 'react';
import { SidebarTrigger } from '@opencompany/ui/components/sidebar';

export function PageHeader({
  title,
  icon,
  description,
  children,
}: {
  title: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
      <SidebarTrigger className="-ml-1 md:hidden" />
      {icon}
      <h1 className="truncate font-semibold">{title}</h1>
      {description && (
        <p className="hidden truncate text-sm text-muted-foreground md:block">{description}</p>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1">{children}</div>
    </header>
  );
}
