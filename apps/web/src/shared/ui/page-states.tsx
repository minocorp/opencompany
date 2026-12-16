import type { ReactNode } from 'react';
import { Button } from '@opencompany/ui/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@opencompany/ui/components/empty';
import { Spinner } from '@opencompany/ui/components/spinner';
import { cn } from '@opencompany/ui/lib/utils';

export function Loading({ className = 'h-full' }: { className?: string }) {
  return (
    <div className={cn('flex items-center justify-center', className)}>
      <Spinner />
    </div>
  );
}

export function LoadingScreen() {
  return (
    <main className="flex min-h-svh items-center justify-center">
      <Spinner />
    </main>
  );
}

export function NotFound({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Empty className="h-full">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{children}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function LoadError({
  onRetry,
  className = 'h-full',
}: {
  onRetry: () => void;
  className?: string;
}) {
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyTitle>Couldn’t load this</EmptyTitle>
        <EmptyDescription>Check your connection, then try again.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
}
