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
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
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

const indent = 14;

type TreeContext = {
  workspace: Workspace;
  viewer: Viewer;
  activeId: string | undefined;
  expanded: Set<string>;
  toggle: (documentId: string) => void;
  create: (parentId: string | null) => void;
  onNavigate: () => void;
};

export function PageTree({
  workspace,
  viewer,
  activeId,
  onNavigate,
}: {
  workspace: Workspace;
  viewer: Viewer;
  activeId: string | undefined;
  onNavigate: () => void;
}) {
  const { data: documents = [] } = useQuery(documentsQuery(workspace.id));
  const create = useCreateDocument(workspace);
  const { expanded, toggle, reveal } = useExpandedPages(workspace.id);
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
  };

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Pages</SidebarGroupLabel>
      <SidebarGroupAction title="New page" onClick={() => create(null)}>
        <PlusIcon />
      </SidebarGroupAction>
      <SidebarGroupContent>
        <SidebarMenu>
          {tree.map((node) => (
            <PageBranch key={node.id} node={node} depth={0} context={context} />
          ))}
          {tree.length === 0 && (
            <SidebarMenuItem>
              <SidebarMenuButton
                className="text-sidebar-foreground/70"
                onClick={() => create(null)}
              >
                <FilePlusIcon /> New page
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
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
  const offset = 8 + depth * indent;

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger render={<SidebarMenuItem />}>
          <SidebarMenuButton
            isActive={node.id === context.activeId}
            style={{ paddingLeft: offset + 20 }}
            className="in-data-popup-open:ring-2 in-data-popup-open:ring-sidebar-ring"
            render={
              <Link
                to="/$workspace/doc/$documentId"
                params={{ workspace: context.workspace.slug, documentId: node.id }}
              />
            }
            onClick={context.onNavigate}
          >
            <DocumentIcon document={node} />
            <span className="truncate">{documentTitle(node)}</span>
          </SidebarMenuButton>
          <button
            type="button"
            aria-label={open ? `Collapse ${documentTitle(node)}` : `Expand ${documentTitle(node)}`}
            aria-expanded={open}
            style={{ left: offset - 2 }}
            className={cn(
              'absolute top-1.5 flex size-5 items-center justify-center rounded-md text-sidebar-foreground/50 hover:bg-sidebar-accent hover:text-sidebar-foreground',
              node.children.length === 0 && 'invisible',
            )}
            onClick={() => context.toggle(node.id)}
          >
            <ChevronRightIcon
              className={cn('size-3.5 transition-transform', open && 'rotate-90')}
            />
          </button>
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
