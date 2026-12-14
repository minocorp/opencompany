import { z } from 'zod';

export const WorkspaceName = z.string().trim().min(1, 'Name your workspace').max(100);

export const WorkspaceSlug = z
  .string()
  .min(2, 'Use at least 2 characters')
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');

export const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .slice(0, 48);

export const logoUrl = (workspace: { id: string; logoId: string | null }) =>
  workspace.logoId ? `/avatars/workspaces/${workspace.id}/${workspace.logoId}` : undefined;
