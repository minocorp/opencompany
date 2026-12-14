import type { QueryClient } from '@tanstack/react-query';
import { FileTextIcon } from 'lucide-react';
import { createElement } from 'react';
import { documentsQuery, documentTitle } from '@/entities/document';
import { MemberAvatar, membersQuery } from '@/entities/member';
import { orpc } from '@/shared/api';
import { matches } from '../lib/slash-items.ts';
import { insertIssue, insertLink, insertMention } from './insert.ts';
import type { MenuItem } from './menu-store.ts';

const perSection = 5;

export type LinkSource = (query: string) => Promise<MenuItem[]>;

export function linkSource(
  queryClient: QueryClient,
  workspace: { id: string; slug: string },
  currentDocumentId?: string,
): LinkSource {
  return async (query) => {
    const search = query.trim();
    const [members, documents, issues] = await Promise.all([
      queryClient.ensureQueryData(membersQuery(workspace.id)),
      queryClient.ensureQueryData(documentsQuery(workspace.id)),
      search
        ? queryClient.fetchQuery({
            ...orpc.issues.list.queryOptions({
              input: { workspaceId: workspace.id, query: search, limit: perSection },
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
      .filter(
        (document) => document.id !== currentDocumentId && matches(documentTitle(document), query),
      )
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
      label: issue.title,
      hint: issue.identifier,
      section: 'Issues',
      run: (editor, range) => insertIssue(editor, range, issue.identifier),
    }));
    return [...people, ...pages, ...linked];
  };
}
