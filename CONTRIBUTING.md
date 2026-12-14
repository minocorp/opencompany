# Contributing

## Setup

```sh
pnpm install
```

This also installs the git hooks (`.vite-hooks/`). Staged files are checked with `vp check --fix` on commit.

Component stories run as browser tests. Install Chromium once:

```sh
pnpm --filter @opencompany/ui exec playwright install chromium
```

## Layout

- `apps/` — things that run
- `packages/` — shared libraries

Tooling lives in one place: `vite.config.ts` (lint, format, test, tasks, staged checks).
Shared versions go in the `catalog` of `pnpm-workspace.yaml`.

## Web app

`apps/web` follows [Feature-Sliced Design](https://fsd.how) 2.1. Layers, from top to bottom:

| Layer       | Holds                                                            |
| ----------- | ---------------------------------------------------------------- |
| `app/`      | entry point, routes (`app/routes`, file based), realtime, styles |
| `pages/`    | one slice per screen                                             |
| `widgets/`  | large blocks used by several pages, such as the sidebar          |
| `features/` | user actions used in several places, such as creating a channel  |
| `entities/` | domain objects: queries, cache updates for events, small views   |
| `shared/`   | code that knows nothing about the domain: API client, forms, lib |

A module imports only from layers below it. Inside a slice use relative paths; across slices import the slice's `index.ts`. Start code in the page that needs it and move it down only when a second page needs it. `vp check` enforces the import rules and `pnpm --filter @opencompany/web lint:fsd` (Steiger) checks the rest.

Shared components belong in `packages/ui`, not in the app.

Server state lives in TanStack Query. The workspace event stream keeps it current: each entity exports a handler that updates or invalidates its queries, so queries never go stale on a timer.

## Design system

`packages/ui` holds every shared component. Add one with shadcn from that folder:

```sh
pnpm dlx shadcn@4.24.1 add <component>
```

Write a `*.stories.tsx` next to a component when you add or change it. Stories are tests: their `play` functions run and every story is checked by axe, so an accessibility violation fails the build.

## Before you open a PR

```sh
vp check
vp test
pnpm knip
pnpm --filter @opencompany/web lint:fsd
```

## Releases

Push a `v*` tag (e.g. `v0.1.0`). CI builds a multi-arch Docker image, pushes it to
`ghcr.io/minocorp/opencompany`, and creates a GitHub Release with generated notes.
