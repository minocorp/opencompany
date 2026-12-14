import type { QueryClient } from '@tanstack/react-query';
import { FileTextIcon } from 'lucide-react';
import { createElement } from 'react';
import { documentsQuery, documentTitle } from '@/entities/document';
import { membersQuery, MemberAvatar } from '@/entities/member';
import { orpc } from '@/shared/api';
import { matches } from '../lib/slash-items.ts';
import { insertLink, insertMention, type MentionSource } from './extensions.ts';
import type { MenuItem } from './menu-store.ts';

const perSection = 5;

export function mentionSource(
  queryClient: QueryClient,
  workspace: { id: string; slug: string },
  documentId: string,
): MentionSource {
  return async (query) => {
    const [members, documents, issues] = await Promise.all([
      queryClient.ensureQueryData(membersQuery(workspace.id)),
      queryClient.ensureQueryData(documentsQuery(workspace.id)),
      query.trim()
        ? queryClient.fetchQuery({
            ...orpc.issues.list.queryOptions({
              input: { workspaceId: workspace.id, query: query.trim(), limit: perSection },
            }),
            staleTime: 10_000,
          })
        : Promise.resolve([]),
    ]);
    const people: MenuItem[] = members
      .filter((member) => matches(member.name, query))
      .slice(0, perSection)
      .map((member) => ({
        key: member.userId,
        label: member.name,
        section: 'People',
        leading: createElement(MemberAvatar, { member, className: 'size-4 text-[0.5rem]' }),
        run: (editor, range) => insertMention(editor, range, member.userId, member.name),
      }));
    const pages: MenuItem[] = documents
      .filter((document) => document.id !== documentId && matches(documentTitle(document), query))
      .slice(0, perSection)
      .map((document) => ({
        key: document.id,
        label: documentTitle(document),
        section: 'Pages',
        ...(document.icon
          ? { leading: createElement('span', { className: 'w-4 text-center' }, document.icon) }
          : { icon: FileTextIcon }),
        run: (editor, range) =>
          insertLink(
            editor,
            range,
            documentTitle(document),
            `/${workspace.slug}/doc/${document.id}`,
          ),
      }));
    const linked: MenuItem[] = issues.map((issue) => ({
      key: issue.id,
      label: `${issue.identifier} ${issue.title}`,
      section: 'Issues',
      run: (editor, range) =>
        insertLink(
          editor,
          range,
          `${issue.identifier} ${issue.title}`,
          `/${workspace.slug}/issue/${issue.identifier}`,
        ),
    }));
    return [...people, ...pages, ...linked];
  };
}
