import type { ReactNode } from 'react';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@opencompany/ui/components/empty';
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
