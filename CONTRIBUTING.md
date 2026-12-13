# Contributing

## Setup

```sh
pnpm install
```

This also installs the git hooks (`.vite-hooks/`). Staged files are checked with `vp check --fix` on commit.

## Layout

- `apps/` — things that run
- `packages/` — shared libraries

Tooling lives in one place: `vite.config.ts` (lint, format, test, tasks, staged checks).
Shared versions go in the `catalog` of `pnpm-workspace.yaml`.

## Before you open a PR

```sh
vp check
vp test
pnpm knip
```

If you changed a published package, add a changeset:

```sh
pnpm changeset
```
