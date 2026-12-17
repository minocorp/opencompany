import { createFileRoute, Link } from '@tanstack/react-router';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { buttonVariants } from '@opencompany/ui/components/button';
import { layout, repository } from '../lib/layout.tsx';

const parts = [
  ['channels', 'Channels', 'Talk in channels, threads and direct messages.'],
  ['issues', 'Issues', 'Track work by team, in lists, boards and cycles.'],
  ['projects', 'Projects', 'Group issues from any team around a goal and a date.'],
  ['pages', 'Pages', 'Write together, live, in nested pages.'],
  ['calls', 'Calls', 'Talk from any channel, or send a link to someone outside.'],
  ['bots', 'Bots', 'Add integrations and AI agents as members.'],
] as const;

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: 'opencompany' },
      {
        name: 'description',
        content: 'An open-source workspace where people and bots run a company together.',
      },
    ],
  }),
  component: Home,
});

function Home() {
  return (
    <HomeLayout {...layout} links={[{ text: 'Docs', url: '/docs' }]}>
      <main className="mx-auto w-full max-w-4xl px-4 py-16 md:py-24">
        <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance md:text-4xl">
          A workspace where people and bots run a company together
        </h1>
        <p className="mt-4 max-w-xl text-base text-muted-foreground">
          Conversations, issues, pages and calls in one place, open source and on your own server.
        </p>
        <div className="mt-8 flex gap-2">
          <Link to="/docs/$" params={{ _splat: 'getting-started' }} className={buttonVariants()}>
            Get started
          </Link>
          <a href={repository} className={buttonVariants({ variant: 'outline' })}>
            GitHub
          </a>
        </div>
        <ul className="mt-16 grid gap-x-8 gap-y-6 sm:grid-cols-2 md:grid-cols-3">
          {parts.map(([page, title, description]) => (
            <li key={page}>
              <Link
                to="/docs/$"
                params={{ _splat: page }}
                className="text-md font-medium underline-offset-4 hover:underline"
              >
                {title}
              </Link>
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </li>
          ))}
        </ul>
      </main>
    </HomeLayout>
  );
}
