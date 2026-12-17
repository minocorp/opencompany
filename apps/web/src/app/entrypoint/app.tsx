import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { ThemeProvider } from 'next-themes';
import { TooltipProvider } from '@opencompany/ui/components/tooltip';
import { registerServiceWorker } from '@/features/push-notifications';
import { desktop } from '@/shared/lib';
import { createQueryClient } from './query-client.ts';
import { createAppRouter } from './router.ts';
import { reloadOnStaleChunks } from './stale-chunks.ts';

const queryClient = createQueryClient();
const router = createAppRouter(queryClient);
registerServiceWorker((path) => void router.navigate({ href: path }));
reloadOnStaleChunks();
desktop?.onNavigate?.((path) => void router.navigate({ href: path }));

export function App() {
  return (
    <ThemeProvider
      attribute="class"
      disableTransitionOnChange
      scriptProps={{ type: 'application/json' }}
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
