import { orpc, type Outputs } from '@/shared/api';

export type DocumentSummary = Outputs['documents']['list'][number];

export const documentsQuery = (workspaceId: string) =>
  orpc.documents.list.queryOptions({ input: { workspaceId } });
