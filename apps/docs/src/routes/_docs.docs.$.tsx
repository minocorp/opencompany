import { createFileRoute, notFound } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { staticFunctionMiddleware } from '@tanstack/start-static-server-functions';
import {
  DocsBody,
  DocsDescription,
  DocsPage,
  DocsTitle,
  MarkdownCopyButton,
  ViewOptionsPopover,
} from 'fumadocs-ui/layouts/docs/page';
import { Step, Steps } from 'fumadocs-ui/components/steps';
import { DefaultNotFound } from 'fumadocs-ui/layouts/home/not-found';
import defaultComponents from 'fumadocs-ui/mdx';
import { Suspense, use } from 'react';
import { docsClient } from '../lib/docs.ts';
import { repository } from '../lib/layout.tsx';
import { source } from '../lib/source.ts';

const loadPage = createServerFn({ method: 'GET' })
  .middleware([staticFunctionMiddleware])
  .validator((slugs: string[]) => slugs)
  .handler(({ data: slugs }) => {
    const page = source.getPage(slugs);
    if (!page) throw notFound();
    const { title, description } = page.data;
    return { path: page.path, url: page.url, title, description };
  });

const components = { ...defaultComponents, Step, Steps };

export const Route = createFileRoute('/_docs/docs/$')({
  loader: async ({ params }) => {
    // Pages are files on a static host, so an unknown one has no data to load.
    if (!docsClient.getPage(`${params._splat || 'index'}.mdx`)) throw notFound();
    const page = await loadPage({ data: params._splat?.split('/').filter(Boolean) ?? [] });
    await docsClient.getPage(page.path)?.preload();
    return page;
  },
  head: ({ loaderData }) =>
    loaderData
      ? {
          meta: [
            { title: `${loaderData.title} | opencompany` },
            { name: 'description', content: loaderData.description },
          ],
        }
      : {},
  component: Page,
  notFoundComponent: () => (
    <DocsPage>
      <DefaultNotFound />
    </DocsPage>
  ),
});

function Page() {
  return (
    <Suspense>
      <Content />
    </Suspense>
  );
}

function Content() {
  const { path, url, title, description } = Route.useLoaderData();
  const page = docsClient.getPage(path);
  if (!page) throw new Error(`Unknown page: ${path}`);
  const { toc } = use(page.load());
  const Body = page.body;
  const markdownUrl = `${url}.md`;

  return (
    <DocsPage toc={toc}>
      <DocsTitle>{title}</DocsTitle>
      <DocsDescription>{description}</DocsDescription>
      <div className="-mt-4 flex items-center gap-2 border-b pb-6">
        <MarkdownCopyButton markdownUrl={markdownUrl} />
        <ViewOptionsPopover
          markdownUrl={markdownUrl}
          githubUrl={`${repository}/blob/main/apps/docs/content/docs/${path}`}
        />
      </div>
      <DocsBody>
        <Body components={components} />
      </DocsBody>
    </DocsPage>
  );
}
