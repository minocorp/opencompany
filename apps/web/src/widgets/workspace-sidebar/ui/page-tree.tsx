import { DndContext, DragOverlay, useDraggable, useDroppable } from '@dnd-kit/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon, FilePlusIcon, PlusIcon } from 'lucide-react';
import { useEffect, type CSSProperties } from 'react';
import { SidebarMenuAction } from '@opencompany/ui/components/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@opencompany/ui/components/tooltip';
import { cn } from '@opencompany/ui/lib/utils';
import {
  ancestorsOf,
  buildTree,
  DocumentIcon,
  documentsQuery,
  documentTitle,
  type DocumentNode,
} from '@/entities/document';
import type { Viewer } from '@/entities/session';
import type { Workspace } from '@/entities/workspace';
import { useCreateDocument, useDocumentActions } from '@/features/manage-document';
import { useExpandedPages } from '../model/expanded-pages.ts';
import { usePageDrag, type DropTarget } from '../model/use-page-drag.ts';
import { SidebarIconButton } from './sidebar-icon-button.tsx';
import { SidebarRow } from './sidebar-row.tsx';
import { EmptyRow, SidebarSection } from './sidebar-section.tsx';

type TreeContext = {
  workspace: Workspace;
  viewer: Viewer;
  activeId: string | undefined;
  expanded: Set<string>;
  toggle: (documentId: string) => void;
  create: (parentId: string | null) => void;
  onNavigate: () => void;
  draggingId: string | null;
  target: DropTarget | null;
};

export function PageTree({
  workspace,
  viewer,
  activeId,
  onNavigate,
  collapsed,
  onToggle,
}: {
  workspace: Workspace;
  viewer: Viewer;
  activeId: string | undefined;
  onNavigate: () => void;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const { data: documents = [], isPending } = useQuery(documentsQuery(workspace.id));
  const create = useCreateDocument(workspace);
  const { expanded, toggle, reveal } = useExpandedPages(workspace.id);
  const drag = usePageDrag(workspace.id, documents, expanded, (documentId) => reveal([documentId]));
  const dragging = documents.find(({ id }) => id === drag.draggingId);
  const tree = buildTree(documents);
  const ancestorKey =
    activeId && documents.length > 0
      ? ancestorsOf(documents, activeId)
          .map(({ id }) => id)
          .join()
      : '';

  // Reveal the open page's ancestors when it changes, not on every refetch.
  useEffect(() => {
    if (ancestorKey) reveal(ancestorKey.split(','));
  }, [activeId, ancestorKey, reveal]);

  const context: TreeContext = {
    workspace,
    viewer,
    activeId,
    expanded,
    toggle,
    create,
    onNavigate,
    draggingId: drag.draggingId,
    target: drag.target,
  };

  return (
    <SidebarSection
      label="Pages"
      collapsed={collapsed}
      onToggle={onToggle}
      action={
        <SidebarIconButton size="icon-xs" label="New page" onClick={() => create(null)}>
          <PlusIcon />
        </SidebarIconButton>
      }
    >
      <DndContext {...drag.context}>
        {tree.map((node) => (
          <PageBranch key={node.id} node={node} depth={0} context={context} />
        ))}
        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="flex h-7 items-center gap-2 rounded-md bg-popover px-2 text-sm shadow-popover">
              <DocumentIcon document={dragging} />
              <span className="truncate">{documentTitle(dragging)}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {tree.length === 0 && !isPending && (
        <EmptyRow onClick={() => create(null)}>
          <FilePlusIcon /> New page
        </EmptyRow>
      )}
    </SidebarSection>
  );
}

function PageBranch({
  node,
  depth,
  context,
}: {
  node: DocumentNode;
  depth: number;
  context: TreeContext;
}) {
  const open = context.expanded.has(node.id);
  const { actions, dialogs } = useDocumentActions(node, context.workspace, context.viewer, {
    activeId: context.activeId,
  });
  const hasChildren = node.children.length > 0;
  const label = documentTitle(node);
  const draggable = useDraggable({ id: node.id });
  const droppable = useDroppable({ id: node.id });
  const zone = context.target?.documentId === node.id ? context.target.zone : null;
  const dropLine =
    'pointer-events-none absolute right-1 left-[calc(0.5rem+var(--depth)*1rem)] h-0.5 rounded-full bg-info';

  return (
    <>
      <SidebarRow
        itemProps={{
          ref: (element: HTMLLIElement | null) => {
            draggable.setNodeRef(element);
            droppable.setNodeRef(element);
          },
          style: { '--depth': depth } as CSSProperties,
          className: cn(
            'group/page',
            context.draggingId === node.id && 'opacity-40',
            zone === 'inside' && 'rounded-md bg-sidebar-accent',
          ),
          ...draggable.listeners,
        }}
        active={node.id === context.activeId}
        link={
          <Link
            to="/$workspace/doc/$documentId"
            params={{ workspace: context.workspace.slug, documentId: node.id }}
          />
        }
        onNavigate={context.onNavigate}
        actions={actions}
        dialogs={dialogs}
        className="pl-[calc(0.5rem+var(--depth)*1rem)]"
        after={
          <>
            {zone === 'before' && <span aria-hidden className={cn(dropLine, '-top-px')} />}
            {zone === 'after' && <span aria-hidden className={cn(dropLine, '-bottom-px')} />}
            {hasChildren && (
              <button
                type="button"
                aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
                aria-expanded={open}
                className="absolute inset-y-0 left-[calc(0.375rem+var(--depth)*1rem)] my-auto flex size-5 items-center justify-center rounded text-sidebar-foreground/70 opacity-0 group-hover/page:opacity-100 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:opacity-100 pointer-coarse:opacity-100"
                onClick={() => context.toggle(node.id)}
              >
                <ChevronRightIcon
                  className={cn('size-3.5 transition-transform', open && 'rotate-90')}
                />
              </button>
            )}
            <Tooltip>
              <TooltipTrigger
                render={
                  <SidebarMenuAction
                    showOnHover
                    aria-label={`Add subpage to ${label}`}
                    onClick={() => {
                      if (!open) context.toggle(node.id);
                      context.create(node.id);
                    }}
                  />
                }
              >
                <PlusIcon />
              </TooltipTrigger>
              <TooltipContent>Add subpage</TooltipContent>
            </Tooltip>
          </>
        }
      >
        <DocumentIcon
          document={node}
          className={cn(hasChildren && 'pointer-coarse:invisible group-hover/page:invisible')}
        />
        <span className="truncate">{label}</span>
      </SidebarRow>
      {open &&
        node.children.map((child) => (
          <PageBranch key={child.id} node={child} depth={depth + 1} context={context} />
        ))}
    </>
  );
}
