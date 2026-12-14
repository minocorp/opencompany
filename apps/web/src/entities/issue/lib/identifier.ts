const issuePath = (workspaceSlug: string, identifier: string) =>
  `/${workspaceSlug}/issue/${identifier}`;

export const issueLink = (workspaceSlug: string, identifier: string) =>
  `${location.origin}${issuePath(workspaceSlug, identifier)}`;

export const teamKeyOf = (identifier: string) => identifier.slice(0, identifier.lastIndexOf('-'));
