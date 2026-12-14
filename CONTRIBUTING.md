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
```

## Releases

Push a `v*` tag (e.g. `v0.1.0`). CI builds a multi-arch Docker image, pushes it to
`ghcr.io/minocorp/opencompany`, and creates a GitHub Release with generated notes.
