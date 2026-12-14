import { QueryClient } from '@tanstack/react-query';
import { errorCode } from '@/shared/api';

const final = new Set(['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'BAD_REQUEST', 'CONFLICT']);

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnWindowFocus: false,
        retry: (failures, error) => !final.has(errorCode(error) ?? '') && failures < 3,
      },
    },
  });
}
