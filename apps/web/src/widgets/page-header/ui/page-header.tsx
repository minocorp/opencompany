import { PlusIcon } from 'lucide-react';
import { Fragment, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { SidebarTrigger } from '@opencompany/ui/components/sidebar';
import { ButtonRow } from '@/shared/ui';
import { cn } from '@opencompany/ui/lib/utils';

export function PageHeader({
  title,
  icon,
  description,
  parents = [],
  tabs,
  children,
}: {
  title: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  parents?: ReactNode[];
  tabs?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 px-4">
      <SidebarTrigger className="-ml-1 md:hidden" />
      <h1 className="flex min-w-0 items-center gap-1.5 font-semibold">
        {parents.map((parent, index) => (
          <Fragment key={index}>
            <span className="hidden shrink-0 font-normal text-muted-foreground md:inline [&_a]:hover:text-foreground">
              {parent}
            </span>
            <span aria-hidden className="hidden font-normal text-muted-foreground/60 md:inline">
              /
            </span>
          </Fragment>
        ))}
        {icon}
        <span className="truncate">{title}</span>
      </h1>
      {description && (
        <p className="hidden truncate text-sm text-muted-foreground md:block">{description}</p>
      )}
      {tabs && (
        <nav aria-label="Views" className="ml-2 flex items-center gap-0.5">
          {tabs}
        </nav>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1">{children}</div>
    </header>
  );
}

export function PageTab({
  active,
  className,
  ...props
}: ComponentProps<typeof Button> & { active: boolean }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className={cn(
        active ? 'bg-muted text-foreground hover:bg-muted' : 'text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

export function ViewBar({ children }: { children: ReactNode }) {
  return (
    <div className="shrink-0 px-4 pb-2">
      <ButtonRow scroll>{children}</ButtonRow>
    </div>
  );
}

export function CreateAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button size="sm" variant="outline" aria-label={label} onClick={onClick}>
      <PlusIcon />
      <span className="max-md:hidden">{label}</span>
    </Button>
  );
}
