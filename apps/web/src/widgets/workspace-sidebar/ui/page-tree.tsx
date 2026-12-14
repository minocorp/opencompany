import { DndContext, DragOverlay, useDraggable, useDroppable } from '@dnd-kit/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon, FilePlusIcon, PlusIcon } from 'lucide-react';
import { useEffect } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '@opencompany/ui/components/context-menu';
import {
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@opencompany/ui/components/sidebar';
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
import { ContextMenuActions } from '@/shared/ui';
import { useExpandedPages } from '../model/expanded-pages.ts';
import { usePageDrag, type DropTarget } from '../model/use-page-drag.ts';
import { SectionAction, SidebarSection } from './sidebar-section.tsx';

const indent = 16;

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
  const { data: documents = [] } = useQuery(documentsQuery(workspace.id));
  const create = useCreateDocument(workspace);
  const { expanded, toggle, reveal } = useExpandedPages(workspace.id);
  const drag = usePageDrag(workspace.id, documents, expanded, (documentId) => reveal([documentId]));
  const dragging = documents.find(({ id }) => id === drag.draggingId);
  const tree = buildTree(documents);
  const ancestorIds =
    activeId && documents.length > 0 ? ancestorsOf(documents, activeId).map(({ id }) => id) : [];
  const ancestorKey = ancestorIds.join();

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
        <SectionAction label="New page" onClick={() => create(null)}>
          <PlusIcon />
        </SectionAction>
      }
    >
      <DndContext {...drag.context}>
        {tree.map((node) => (
          <PageBranch key={node.id} node={node} depth={0} context={context} />
        ))}
        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="flex h-8 items-center gap-2 rounded-md bg-sidebar-accent px-2 text-sm shadow-md">
              <DocumentIcon document={dragging} />
              <span className="truncate">{documentTitle(dragging)}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {tree.length === 0 && (
        <SidebarMenuItem>
          <SidebarMenuButton className="text-sidebar-foreground/70" onClick={() => create(null)}>
            <FilePlusIcon /> New page
          </SidebarMenuButton>
        </SidebarMenuItem>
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
  const lineStyle = { left: 8 + depth * indent };

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <SidebarMenuItem
              ref={(element: HTMLLIElement | null) => {
                draggable.setNodeRef(element);
                droppable.setNodeRef(element);
              }}
              className={cn(
                'group/page',
                context.draggingId === node.id && 'opacity-40',
                zone === 'inside' && 'rounded-md ring-2 ring-sidebar-ring',
              )}
              {...draggable.listeners}
            />
          }
        >
          {zone === 'before' && (
            <span
              aria-hidden
              style={lineStyle}
              className="pointer-events-none absolute -top-px right-1 h-0.5 rounded-full bg-sidebar-primary"
            />
          )}
          {zone === 'after' && (
            <span
              aria-hidden
              style={lineStyle}
              className="pointer-events-none absolute -bottom-px right-1 h-0.5 rounded-full bg-sidebar-primary"
            />
          )}
          <SidebarMenuButton
            isActive={node.id === context.activeId}
            style={{ paddingLeft: 8 + depth * indent }}
            className="in-data-popup-open:ring-2 in-data-popup-open:ring-sidebar-ring"
            render={
              <Link
                to="/$workspace/doc/$documentId"
                params={{ workspace: context.workspace.slug, documentId: node.id }}
              />
            }
            onClick={context.onNavigate}
          >
            <DocumentIcon
              document={node}
              className={cn(hasChildren && 'group-hover/page:invisible')}
            />
            <span className="truncate">{label}</span>
          </SidebarMenuButton>
          {hasChildren && (
            <button
              type="button"
              aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
              aria-expanded={open}
              style={{ left: 6 + depth * indent }}
              className="absolute top-1.5 flex size-5 items-center justify-center rounded text-sidebar-foreground/70 opacity-0 group-hover/page:opacity-100 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:opacity-100"
              onClick={() => context.toggle(node.id)}
            >
              <ChevronRightIcon
                className={cn('size-3.5 transition-transform', open && 'rotate-90')}
              />
            </button>
          )}
          <SidebarMenuAction
            showOnHover
            title="Add subpage"
            onClick={() => {
              if (!open) context.toggle(node.id);
              context.create(node.id);
            }}
          >
            <PlusIcon />
          </SidebarMenuAction>
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-44">
          <ContextMenuActions actions={actions} />
        </ContextMenuContent>
        {dialogs}
      </ContextMenu>
      {open &&
        node.children.map((child) => (
          <PageBranch key={child.id} node={child} depth={depth + 1} context={context} />
        ))}
    </>
  );
}
