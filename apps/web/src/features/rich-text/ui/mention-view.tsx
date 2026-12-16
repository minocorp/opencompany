import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { useOpenChannel } from '@/entities/channel';
import { MemberChip } from '@/entities/member';
import { useRichTextScope } from '../model/scope.ts';

export function MentionView({ node }: NodeViewProps) {
  const { workspace, viewerId } = useRichTextScope();
  const label = node.attrs['label'];
  const openChannel = useOpenChannel(workspace.slug);
  return (
    <NodeViewWrapper as="span" data-mention={node.attrs['id']}>
      <MemberChip
        workspace={workspace}
        userId={String(node.attrs['id'])}
        viewerId={viewerId}
        label={typeof label === 'string' ? label : undefined}
        onOpen={(channelId) => void openChannel(channelId)}
      />
    </NodeViewWrapper>
  );
}
