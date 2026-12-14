import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { MemberChip } from '@/entities/member';
import { useRichTextScope } from '../model/scope.ts';

export function MentionView({ node }: NodeViewProps) {
  const { workspace, viewerId } = useRichTextScope();
  const label = node.attrs['label'];
  return (
    <NodeViewWrapper as="span" data-mention={node.attrs['id']}>
      <MemberChip
        workspace={workspace}
        userId={String(node.attrs['id'])}
        viewerId={viewerId}
        label={typeof label === 'string' ? label : undefined}
      />
    </NodeViewWrapper>
  );
}
