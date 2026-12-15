import type { ReactNode } from 'react';
import { cn } from '@opencompany/ui/lib/utils';
import type { Workspace } from '@/entities/workspace';
import { useDocumentTitle } from '@/shared/lib';
import { contentColumn, objectBody } from '@/shared/ui';
import { PageHeader } from '@/widgets/page-header';

export function SettingsPage({
  title,
  workspace,
  children,
}: {
  title: string;
  workspace: Workspace;
  children: ReactNode;
}) {
  useDocumentTitle(title, workspace.name);
  return (
    <div className="flex h-full flex-col">
      <PageHeader title={title} />
      <div className="flex-1 overflow-y-auto">
        <div className={cn(contentColumn, objectBody)}>{children}</div>
      </div>
    </div>
  );
}
