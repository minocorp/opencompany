import { ChevronRightIcon, XIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import { cn } from '@opencompany/ui/lib/utils';

export const contentColumn = 'mx-auto w-full max-w-3xl px-4 md:px-8';

export const propertyButton = 'h-8 w-full justify-start gap-2 px-2 font-normal';

/**
 * A row of ghost buttons that bleeds by their padding. `scroll` keeps it on one line; its inner
 * padding leaves room for the focus outline, which the scroll box would otherwise clip.
 */
export function ButtonRow({ scroll, children }: { scroll?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'flex items-center gap-1 [&>*]:w-auto [&>*]:shrink-0',
        scroll ? '-mx-3 -my-1 overflow-x-auto p-1' : '-mx-2 flex-wrap',
      )}
    >
      {children}
    </div>
  );
}

export function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-1">
      <span className="flex h-8 items-center text-xs text-muted-foreground">{label}</span>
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
    <section aria-label={title} className="grid grid-cols-1 gap-3">
      <header className="flex min-h-6 items-end justify-between gap-4">
        <div className="grid min-w-0 gap-0.5">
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

export const objectBody = 'grid grid-cols-1 gap-8 pt-8 pb-10';

/**
 * The sticky heading over a group of rows. With `onOpenChange` it collapses the group, and its
 * chevron sits in the row's 16px gutter. `action` sits at the right edge.
 */
export function GroupHeading({
  children,
  icon,
  count,
  action,
  open = true,
  onOpenChange,
}: {
  children: ReactNode;
  icon?: ReactNode;
  count?: number;
  action?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const label = (
    <>
      {icon}
      <span className="truncate">{children}</span>
      {count !== undefined && (
        <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
      )}
    </>
  );
  return (
    <div className="group/heading sticky top-0 z-20 flex h-9 items-center gap-2 bg-background px-4 text-sm">
      <h2 className="flex min-w-0 flex-1 items-center gap-2 self-stretch font-medium">
        {onOpenChange ? (
          <button
            type="button"
            aria-expanded={open}
            className="flex min-w-0 flex-1 items-center gap-2 self-stretch text-left"
            onClick={() => onOpenChange(!open)}
          >
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 flex w-4 items-center justify-center"
            >
              <ChevronRightIcon
                className={cn(
                  'size-3 text-muted-foreground transition-transform',
                  open &&
                    'rotate-90 pointer-fine:opacity-0 pointer-fine:group-focus-within/heading:opacity-100 pointer-fine:group-hover/heading:opacity-100',
                )}
              />
            </span>
            {label}
          </button>
        ) : (
          label
        )}
      </h2>
      {action}
    </div>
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
    // Escape closes the panel from inside it, or when nothing else has focus.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const focus = document.activeElement;
      if (!focus || focus === document.body || panel.current?.contains(focus)) close.current();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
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
        <h2 className="min-w-0 flex-1 truncate font-semibold">{title}</h2>
        <Button
          size="icon-sm"
          variant="ghost"
          className="-mr-1.5"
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
