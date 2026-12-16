import { XIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';

export const contentColumn = 'mx-auto w-full max-w-3xl px-4 md:px-8';

export const propertyButton = 'h-8 w-full justify-start gap-2 px-2 font-normal';

export function ButtonRow({ scroll, children }: { scroll?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        '-mx-2 flex items-center gap-1 [&>*]:w-auto [&>*]:shrink-0',
        scroll ? 'overflow-x-auto' : 'flex-wrap',
      )}
    >
      {children}
    </div>
  );
}

export function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-center gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export const objectTitle =
  'field-focus field-sizing-content -mx-2 box-content w-full resize-none rounded-lg bg-transparent px-2 text-2xl font-semibold placeholder:text-muted-foreground/50';

export function SectionHeading({ children }: { children: ReactNode }) {
  return <h2 className="text-md font-semibold">{children}</h2>;
}

export function Section({
  title,
  count,
  description,
  action,
  children,
}: {
  title: string;
  count?: number;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="grid gap-3">
      <header className="flex min-h-6 items-end justify-between gap-4">
        <div className="grid gap-0.5">
          <SectionHeading>
            {title}
            {count ? (
              <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{count}</span>
            ) : null}
          </SectionHeading>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export const objectBody = 'grid gap-8 pt-8 pb-10';

export function GroupHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="sticky top-0 z-10 flex h-9 items-center gap-2 bg-background/95 px-4 text-sm font-medium backdrop-blur">
      {children}
    </h2>
  );
}

export function SidePanel({
  label,
  title,
  onClose,
  className,
  children,
}: {
  label: string;
  title: ReactNode;
  onClose: () => void;
  className?: string;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close.current();
    };
    element.addEventListener('keydown', escape);
    return () => element.removeEventListener('keydown', escape);
  }, []);
  return (
    <aside
      ref={panel}
      aria-label={label}
      className={cn(
        'fixed inset-0 z-40 flex flex-col bg-background md:static md:z-auto md:w-96 md:shrink-0 md:pl-2',
        className,
      )}
    >
      <header className="flex h-12 shrink-0 items-center gap-2 px-4">
        <h2 className="flex min-w-0 items-baseline gap-2 font-semibold">{title}</h2>
        <Button
          size="icon-sm"
          variant="ghost"
          className="ml-auto"
          aria-label={`Close ${label.toLowerCase()}`}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </header>
      {children}
    </aside>
  );
}

export function PropertiesPanel({ children }: { children: ReactNode }) {
  return (
    <aside aria-label="Properties" className="hidden w-72 shrink-0 overflow-y-auto p-3 md:block">
      {children}
    </aside>
  );
}
