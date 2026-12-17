import { createFileRoute, Outlet } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { staticFunctionMiddleware } from '@tanstack/start-static-server-functions';
import { useFumadocsLoader } from 'fumadocs-core/source/client';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { layout } from '../lib/layout.tsx';
import { source } from '../lib/source.ts';

const loadTree = createServerFn({ method: 'GET' })
  .middleware([staticFunctionMiddleware])
  .handler(async () => ({ pageTree: await source.serializePageTree(source.getPageTree()) }));

export const Route = createFileRoute('/_docs')({
  loader: () => loadTree(),
  staleTime: Infinity,
  component: Layout,
});

function Layout() {
  const { pageTree } = useFumadocsLoader(Route.useLoaderData());

  return (
    <DocsLayout {...layout} tree={pageTree}>
      <Outlet />
    </DocsLayout>
  );
}
