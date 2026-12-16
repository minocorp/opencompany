import { DndContext, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CircleDashedIcon, LinkIcon, StarOffIcon } from 'lucide-react';
import { Fragment, type ReactElement, type ReactNode } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from '@opencompany/ui/components/context-menu';
import { SidebarMenuButton, SidebarMenuItem } from '@opencompany/ui/components/sidebar';
import type { Channel } from '@/entities/channel';
import { DocumentIcon, documentLink, documentsQuery, documentTitle } from '@/entities/document';
import { favoritesQuery, type Favorite } from '@/entities/favorite';
import { issueLink, StatusIcon, statusOf, teamsQuery } from '@/entities/issue';
import type { Workspace } from '@/entities/workspace';
import { useRemoveFavorite } from '@/features/favorite';
import { orpc, toastError } from '@/shared/api';
import { copyText } from '@/shared/lib';
import { ContextMenuActions } from '@/shared/ui';
import { useDragSensors } from '../model/drag-sensors.ts';
import { SidebarSection } from './sidebar-section.tsx';
import { SortableItem, type ItemProps } from './sortable-item.tsx';

function FavoriteLink({
  itemProps,
  active,
  icon,
  label,
  anchor,
  href,
  onRemove,
  onNavigate,
}: {
  itemProps: ItemProps;
  active: boolean;
  icon: ReactNode;
  label: string;
  anchor: ReactElement;
  href: string;
  onRemove: () => void;
  onNavigate: () => void;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger render={<SidebarMenuItem {...itemProps} />}>
        <SidebarMenuButton
          isActive={active}
          render={anchor}
          onClick={onNavigate}
          className="in-data-popup-open:bg-sidebar-accent"
        >
          {icon}
          <span className="truncate">{label}</span>
        </SidebarMenuButton>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-44">
        <ContextMenuActions
          actions={[
            { label: 'Remove from favorites', icon: StarOffIcon, onSelect: onRemove },
            {
              label: 'Copy link',
              icon: LinkIcon,
              onSelect: () => void copyText(href, 'Link copied'),
            },
          ]}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function FavoritesSection({
  workspace,
  channels,
  active,
  collapsed,
  onToggle,
  onNavigate,
  renderChannel,
}: {
  workspace: Workspace;
  channels: Channel[];
  active: {
    channelId: string | undefined;
    documentId: string | undefined;
    identifier: string | undefined;
  };
  collapsed: boolean;
  onToggle: () => void;
  onNavigate: () => void;
  renderChannel: (channel: Channel, itemProps: ItemProps) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const query = favoritesQuery(workspace.id);
  const { data: favorites = [] } = useQuery(query);
  const { data: documents = [] } = useQuery(documentsQuery(workspace.id));
  const { data: teams = [] } = useQuery(teamsQuery(workspace.id));
  const sensors = useDragSensors();
  const move = useMutation(
    orpc.favorites.move.mutationOptions({
      onError: toastError,
      onSettled: () => queryClient.invalidateQueries({ queryKey: query.queryKey }),
    }),
  );
  const remove = useRemoveFavorite(workspace.id);

  const channelsById = new Map(channels.map((channel) => [channel.id, channel]));
  const documentsById = new Map(documents.map((document) => [document.id, document]));
  const shown = favorites.filter(
    (favorite) =>
      (favorite.channelId && channelsById.has(favorite.channelId)) ||
      (favorite.documentId && documentsById.has(favorite.documentId)) ||
      favorite.issue,
  );
  if (shown.length === 0) return null;

  const onDragEnd = ({ active: dragged, over }: DragEndEvent) => {
    if (!over || dragged.id === over.id) return;
    const from = shown.findIndex(({ id }) => id === dragged.id);
    const to = shown.findIndex(({ id }) => id === over.id);
    const reordered = arrayMove(shown, from, to);
    queryClient.setQueryData(query.queryKey, reordered);
    move.mutate({ favoriteId: String(dragged.id), afterId: reordered[to - 1]?.id ?? null });
  };

  const render = (favorite: Favorite, itemProps: ItemProps) => {
    const removeThis = () => remove.mutate({ favoriteId: favorite.id });
    if (favorite.channelId) return renderChannel(channelsById.get(favorite.channelId)!, itemProps);
    if (favorite.documentId) {
      const document = documentsById.get(favorite.documentId)!;
      return (
        <FavoriteLink
          key={favorite.id}
          itemProps={itemProps}
          active={active.documentId === document.id}
          icon={<DocumentIcon document={document} />}
          label={documentTitle(document)}
          href={documentLink(workspace.slug, document.id)}
          anchor={
            <Link
              to="/$workspace/doc/$documentId"
              params={{ workspace: workspace.slug, documentId: document.id }}
            />
          }
          onRemove={removeThis}
          onNavigate={onNavigate}
        />
      );
    }
    const issue = favorite.issue!;
    const status = statusOf(teams, issue);
    return (
      <FavoriteLink
        key={favorite.id}
        itemProps={itemProps}
        active={active.identifier?.toUpperCase() === issue.identifier}
        icon={status ? <StatusIcon status={status} /> : <CircleDashedIcon />}
        label={issue.title}
        href={issueLink(workspace.slug, issue.identifier)}
        anchor={
          <Link
            to="/$workspace/issue/$identifier"
            params={{ workspace: workspace.slug, identifier: issue.identifier }}
          />
        }
        onRemove={removeThis}
        onNavigate={onNavigate}
      />
    );
  };

  const isActive = (favorite: Favorite) =>
    (favorite.channelId !== null && favorite.channelId === active.channelId) ||
    (favorite.documentId !== null && favorite.documentId === active.documentId) ||
    (favorite.issue !== null && favorite.issue.identifier === active.identifier?.toUpperCase());

  return (
    <SidebarSection
      label="Favorites"
      collapsed={collapsed}
      onToggle={onToggle}
      peek={shown.filter(isActive).map((favorite) => (
        <Fragment key={favorite.id}>{render(favorite, {})}</Fragment>
      ))}
    >
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <SortableContext items={shown.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
          {shown.map((favorite) => (
            <SortableItem key={favorite.id} id={favorite.id}>
              {(itemProps) => render(favorite, itemProps)}
            </SortableItem>
          ))}
        </SortableContext>
      </DndContext>
    </SidebarSection>
  );
}
