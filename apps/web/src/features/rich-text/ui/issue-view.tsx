import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { IssueChip } from '@/entities/issue';
import { useRichTextScope } from '../model/scope.ts';

export function IssueView({ node }: NodeViewProps) {
  const { workspace } = useRichTextScope();
  return (
    <NodeViewWrapper as="span" data-issue={node.attrs['identifier']}>
      <IssueChip workspace={workspace} identifier={String(node.attrs['identifier'])} />
    </NodeViewWrapper>
  );
}
