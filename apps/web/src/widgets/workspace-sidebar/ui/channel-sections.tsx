import { DndContext, useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CompassIcon,
  EllipsisIcon,
  FolderPlusIcon,
  HashIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@opencompany/ui/components/confirm-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@opencompany/ui/components/dropdown-menu';
import { SidebarMenuButton, SidebarMenuItem } from '@opencompany/ui/components/sidebar';
import { cn } from '@opencompany/ui/lib/utils';
import { categoriesQuery, type Category, type Channel } from '@/entities/channel';
import type { Workspace } from '@/entities/workspace';
import { errorMessage, orpc } from '@/shared/api';
import { needsAttention, uncategorized } from '../model/arrangement.ts';
import {
  categoryDragId,
  containerDragId,
  useChannelArrangement,
} from '../model/use-channel-arrangement.ts';
import { CategoryDialog } from './category-dialog.tsx';
import { SectionAction, SidebarSection } from './sidebar-section.tsx';

type RenderChannel = (
  channel: Channel,
  itemProps?: Parameters<typeof SidebarMenuItem>[0],
) => ReactNode;

function SortableChannel({
  channel,
  disabled,
  render,
}: {
  channel: Channel;
  disabled: boolean;
  render: RenderChannel;
}) {
  const { setNodeRef, transform, transition, listeners, isDragging } = useSortable({
    id: channel.id,
    disabled,
  });
  return render(channel, {
    ref: setNodeRef,
    style: { transform: CSS.Translate.toString(transform), transition },
    className: cn(isDragging && 'z-10 opacity-60'),
    ...listeners,
  });
}

function CategorySection({
  id,
  label,
  channels,
  activeId,
  canArrange,
  sortable,
  collapsed,
  onToggle,
  action,
  empty,
  render,
}: {
  id: string;
  label: string;
  channels: Channel[];
  activeId: string | undefined;
  canArrange: boolean;
  sortable: boolean;
  collapsed: boolean;
  onToggle: () => void;
  action: ReactNode;
  empty?: ReactNode;
  render: RenderChannel;
}) {
  const sortableCategory = useSortable({
    id: categoryDragId(id),
    disabled: !canArrange || !sortable,
  });
  const droppable = useDroppable({ id: containerDragId(id), disabled: !canArrange });
  const rows = channels.map((channel) => (
    <SortableChannel key={channel.id} channel={channel} disabled={!canArrange} render={render} />
  ));
  const peek = channels
    .filter((channel) => channel.id === activeId || needsAttention(channel))
    .map((channel) => render(channel));

  return (
    <SidebarSection
      label={label}
      collapsed={collapsed}
      onToggle={onToggle}
      action={action}
      peek={peek.length > 0 ? peek : null}
      groupProps={{
        ref: (node) => {
          sortableCategory.setNodeRef(node);
          droppable.setNodeRef(node);
        },
        style: {
          transform: CSS.Translate.toString(sortableCategory.transform),
          transition: sortableCategory.transition,
        },
        className: cn(
          sortableCategory.isDragging && 'z-10 opacity-60',
          droppable.isOver && channels.length === 0 && 'rounded-md bg-sidebar-accent/50',
        ),
      }}
      labelProps={sortable && canArrange ? { ...sortableCategory.listeners } : {}}
    >
      <SortableContext items={channels.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
        {rows}
      </SortableContext>
      {channels.length === 0 && empty}
    </SidebarSection>
  );
}

export function ChannelSections({
  workspace,
  rooms,
  activeId,
  isCollapsed,
  onToggle,
  onCreateChannel,
  onBrowse,
  render,
}: {
  workspace: Workspace;
  rooms: Channel[];
  activeId: string | undefined;
  isCollapsed: (id: string) => boolean;
  onToggle: (id: string) => void;
  onCreateChannel: (categoryId: string | null) => void;
  onBrowse: () => void;
  render: RenderChannel;
}) {
  const queryClient = useQueryClient();
  const { data: categories = [] } = useQuery(categoriesQuery(workspace.id));
  const canArrange = workspace.role !== 'member';
  const { arrangement, context } = useChannelArrangement(workspace.id, categories, rooms);
  const [editing, setEditing] = useState<{ category: Category | null } | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const remove = useMutation(
    orpc.categories.delete.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.categories.key() }),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  const byId = new Map(rooms.map((room) => [room.id, room]));
  const categoriesById = new Map(categories.map((category) => [category.id, category]));
  const channelsIn = (key: string) =>
    (arrangement.channels[key] ?? []).flatMap((id) => byId.get(id) ?? []);
  const sectionKey = (key: string) => (key === uncategorized ? 'channels' : `category:${key}`);

  const createMenu = (categoryId: string | null) => (
    <>
      <DropdownMenuItem onClick={() => onCreateChannel(categoryId)}>
        <HashIcon /> Create channel
      </DropdownMenuItem>
      <DropdownMenuItem onClick={onBrowse}>
        <CompassIcon /> Browse channels
      </DropdownMenuItem>
    </>
  );

  const categoryAction = (category: Category) => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<SectionAction label={`${category.name} options`} />}>
        <EllipsisIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {createMenu(category.id)}
        {canArrange && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setEditing({ category })}>
              <PencilIcon /> Rename category
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(category)}>
              <TrashIcon /> Delete category
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const uncategorizedAction = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<SectionAction label="Add channels" />}>
        <PlusIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        {createMenu(null)}
        {canArrange && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setEditing({ category: null })}>
              <FolderPlusIcon /> Create category
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const visibleCategories = arrangement.categoryIds.flatMap((id) => {
    const category = categoriesById.get(id);
    if (!category) return [];
    return canArrange || channelsIn(id).length > 0 ? [category] : [];
  });
  const loose = channelsIn(uncategorized);
  const dropHint = (
    <SidebarMenuItem>
      <p className="flex h-7 items-center px-2 text-xs text-sidebar-foreground/50">
        Drag channels here
      </p>
    </SidebarMenuItem>
  );

  return (
    <DndContext {...context}>
      <SortableContext
        items={visibleCategories.map(({ id }) => categoryDragId(id))}
        strategy={verticalListSortingStrategy}
      >
        {visibleCategories.map((category) => (
          <CategorySection
            key={category.id}
            id={category.id}
            label={category.name}
            channels={channelsIn(category.id)}
            activeId={activeId}
            canArrange={canArrange}
            sortable
            collapsed={isCollapsed(sectionKey(category.id))}
            onToggle={() => onToggle(sectionKey(category.id))}
            action={categoryAction(category)}
            empty={dropHint}
            render={render}
          />
        ))}
      </SortableContext>
      {(loose.length > 0 || visibleCategories.length === 0 || canArrange) && (
        <CategorySection
          id={uncategorized}
          label="Channels"
          channels={loose}
          activeId={activeId}
          canArrange={canArrange}
          sortable={false}
          collapsed={isCollapsed(sectionKey(uncategorized))}
          onToggle={() => onToggle(sectionKey(uncategorized))}
          action={uncategorizedAction}
          empty={
            rooms.length === 0 ? (
              <SidebarMenuItem>
                <SidebarMenuButton className="text-sidebar-foreground/70" onClick={onBrowse}>
                  <CompassIcon /> Browse channels
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : (
              canArrange && dropHint
            )
          }
          render={render}
        />
      )}
      <CategoryDialog
        key={editing?.category?.id ?? 'new'}
        workspaceId={workspace.id}
        category={editing?.category ?? null}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'category'}?`}
        description="Its channels stay and move to Channels. Nobody loses access."
        confirm="Delete"
        onConfirm={() => deleting && remove.mutate({ categoryId: deleting.id })}
      />
    </DndContext>
  );
}
