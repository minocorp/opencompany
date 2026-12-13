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

## Releases

Push a `v*` tag (e.g. `v0.1.0`). CI builds a multi-arch Docker image, pushes it to
`ghcr.io/minocorp/opencompany`, and creates a GitHub Release with generated notes.
