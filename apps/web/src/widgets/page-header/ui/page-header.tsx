import { PlusIcon } from 'lucide-react';
import { Fragment, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { SidebarTrigger, useSidebar } from '@opencompany/ui/components/sidebar';
import { cn } from '@opencompany/ui/lib/utils';
import { isNotFound } from '@/shared/api';
import { ButtonRow, Loading, LoadError, NotFound } from '@/shared/ui';

/**
 * The 48px bar on top of every page. The sidebar trigger shows on mobile, and on desktop while
 * the sidebar is collapsed. Parents shrink before the title does; on mobile only the nearest
 * parent shows, as the way up.
 */
export function PageHeader({
  title,
  icon,
  description,
  parents = [],
  tabs,
  children,
}: {
  title?: ReactNode;
  icon?: ReactNode;
  description?: ReactNode;
  parents?: ReactNode[];
  tabs?: ReactNode;
  children?: ReactNode;
}) {
  const { state } = useSidebar();
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 px-4">
      <SidebarTrigger className={cn('-ml-1.5', state === 'expanded' && 'md:hidden')} />
      {(parents.length > 0 || icon || title) && (
        <h1 className="flex min-w-0 items-center gap-1.5 font-semibold">
          {parents.map((parent, index) => {
            const far = index < parents.length - 1;
            return (
              <Fragment key={index}>
                <span
                  className={cn(
                    'max-w-40 min-w-0 shrink-[10] truncate font-normal text-muted-foreground [&_a]:hover:text-foreground',
                    far && 'max-md:hidden',
                  )}
                >
                  {parent}
                </span>
                <span
                  aria-hidden
                  className={cn('font-normal text-muted-foreground/60', far && 'max-md:hidden')}
                >
                  /
                </span>
              </Fragment>
            );
          })}
          {icon}
          {title && <span className="truncate">{title}</span>}
        </h1>
      )}
      {description && (
        <p className="hidden min-w-0 flex-1 basis-0 truncate text-sm text-muted-foreground md:block">
          {description}
        </p>
      )}
      {tabs && (
        <nav aria-label="Views" className="ml-2 flex shrink-0 items-center gap-0.5">
          {tabs}
        </nav>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-1">{children}</div>
    </header>
  );
}

export function PageTab({
  active,
  render,
  className,
  ...props
}: ComponentProps<typeof Button> & { active: boolean }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      {...(render
        ? { render, nativeButton: false, 'aria-current': active ? 'page' : undefined }
        : { 'aria-pressed': active })}
      className={cn(
        active ? 'bg-muted text-foreground hover:bg-muted' : 'text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

/**
 * Filters under the header. They scroll sideways on a narrow screen while `end`, such as the
 * view switch, stays pinned to the right.
 */
export function ViewBar({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-2 px-4 pb-2">
      <div className="min-w-0 flex-1">
        <ButtonRow scroll>{children}</ButtonRow>
      </div>
      {end}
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

type PageQuery = { isPending: boolean; error: unknown; refetch: () => unknown };

/**
 * What a page shows before it has its subject: a spinner while `query` loads, a retry when it
 * fails, and `notFound` when it is missing. The header stays, so the sidebar is reachable.
 */
export function PageStatus({
  query,
  notFound,
}: {
  query?: PageQuery;
  notFound: { title: string; description: ReactNode };
}) {
  return (
    <>
      <PageHeader />
      <div className="flex min-h-0 flex-1 flex-col">
        <StatusBody query={query} notFound={notFound} />
      </div>
    </>
  );
}

function StatusBody({
  query,
  notFound,
}: {
  query: PageQuery | undefined;
  notFound: { title: string; description: ReactNode };
}) {
  if (query?.isPending) return <Loading />;
  if (query?.error && !isNotFound(query.error))
    return <LoadError onRetry={() => void query.refetch()} />;
  return <NotFound title={notFound.title}>{notFound.description}</NotFound>;
}
