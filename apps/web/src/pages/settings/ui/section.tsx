import type { UseQueryResult } from '@tanstack/react-query';
import type { ComponentProps, ReactNode } from 'react';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@opencompany/ui/components/item';
import { cn } from '@opencompany/ui/lib/utils';
import { Loading, LoadError, Section } from '@/shared/ui';

/** Rows bleed by the gutter, so their text lands on the same line as the section title. */
export function RowList({ className, ...props }: ComponentProps<typeof ItemGroup>) {
  return <ItemGroup className={cn('-mx-4', className)} {...props} />;
}

/** A titled section made of rows. Rows are `<Item render={<li />}>` or `SettingRow`. */
export function SettingsSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Section title={title} description={description} action={action}>
      <RowList>{children}</RowList>
    </Section>
  );
}

/** Buttons at a row's right edge. Their padding bleeds so the last label lands on the edge. */
export function RowActions({ className, ...props }: ComponentProps<typeof ItemActions>) {
  return <ItemActions className={cn('-mr-2.5', className)} {...props} />;
}

function RowNote({ children }: { children: ReactNode }) {
  return (
    <li className="flex min-h-9 items-center px-4 text-sm text-muted-foreground">{children}</li>
  );
}

/**
 * What a list of rows shows when it has none to show: a spinner while it loads, a retry when it
 * failed, and `empty` only when it loaded with nothing in it.
 */
export function RowsState({
  query,
  count,
  empty,
}: {
  query: Pick<UseQueryResult, 'isPending' | 'isLoadingError' | 'refetch'>;
  count: number;
  empty: ReactNode;
}) {
  if (query.isPending)
    return (
      <li>
        <Loading className="py-6" />
      </li>
    );
  if (query.isLoadingError)
    return (
      <li>
        <LoadError className="p-4" onRetry={() => void query.refetch()} />
      </li>
    );
  return count === 0 ? <RowNote>{empty}</RowNote> : null;
}

/** A label, an optional description and the control it sets. The control wraps below on a narrow screen. */
export function SettingRow({
  label,
  description,
  htmlFor,
  children,
}: {
  label: string;
  description?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <Item render={<li />} className="flex-wrap py-2">
      <ItemContent className="min-w-40">
        <ItemTitle>{htmlFor ? <label htmlFor={htmlFor}>{label}</label> : label}</ItemTitle>
        {description && <ItemDescription>{description}</ItemDescription>}
      </ItemContent>
      <div className="ml-auto max-w-full min-w-0">{children}</div>
    </Item>
  );
}
