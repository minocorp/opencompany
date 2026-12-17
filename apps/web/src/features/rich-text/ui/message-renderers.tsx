import { useMemo, type ReactNode } from 'react';
import { useOpenChannel } from '@/entities/channel';
import { PageChip } from '@/entities/document';
import { IssueChip } from '@/entities/issue';
import { MemberChip } from '@/entities/member';
import { MessageBody } from '@/entities/message';

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

function internalPath(href: string) {
  if (href.startsWith('/')) return href;
  try {
    const url = new URL(href);
    return url.origin === location.origin ? url.pathname : null;
  } catch {
    return null;
  }
}

export function useMessageRenderers(workspace: { id: string; slug: string }, viewerId: string) {
  const { page, issue } = useMemo(
    () => ({
      page: new RegExp(`^/${workspace.slug}/doc/(${uuid})$`, 'i'),
      issue: new RegExp(`^/${workspace.slug}/issue/([A-Z][A-Z0-9]*-\\d+)$`, 'i'),
    }),
    [workspace.slug],
  );
  const openChannel = useOpenChannel(workspace.slug);
  return {
    mention: (userId: string) => (
      <MemberChip
        workspace={workspace}
        userId={userId}
        viewerId={viewerId}
        onOpen={(channelId) => void openChannel(channelId)}
      />
    ),
    reference: (identifier: string) => <IssueChip workspace={workspace} identifier={identifier} />,
    link: (href: string, children: ReactNode) => {
      const path = internalPath(href);
      const pageMatch = path ? page.exec(path) : null;
      if (pageMatch)
        return (
          <PageChip
            workspace={workspace}
            documentId={pageMatch[1]!.toLowerCase()}
            fallback={children}
          />
        );
      const issueMatch = path ? issue.exec(path) : null;
      if (issueMatch)
        return <IssueChip workspace={workspace} identifier={issueMatch[1]!.toUpperCase()} />;
      return undefined;
    },
  };
}

export function useBotMarkdown(workspace: { id: string; slug: string }, viewerId: string) {
  const renderers = useMessageRenderers(workspace, viewerId);
  return (text: string) => <MessageBody body={text} {...renderers} />;
}
