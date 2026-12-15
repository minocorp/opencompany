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

Tokens live in `packages/ui/src/styles/tokens.css`, and the Storybook pages under Foundations show them. Rules:

- Color comes from a token: `text-success`, `bg-warning/10`, `bg-status-progress`, `style={{ color: 'var(--status-done)' }}`. No raw palette classes (`text-emerald-600`) and no hex values in product code. The exceptions are user-chosen colors such as labels and media overlays (`bg-black/60`, `text-white`) that sit on photos or video.
- Text sizes come from the scale: `text-2xs` (11px) up to `text-2xl`, plus `text-code` for code. No `text-[0.625rem]`.
- Group with space and type, not lines, bands or boxes: no borders, dividers, separator lines or tinted bands inside a surface. A tinted box is only for something you act on (a field, an attachment, a draggable card). A side panel that has to stand apart floats with `shadow-popover`.
- Floating layers use `shadow-popover` (menus, popovers, toolbars) or `shadow-dialog` (dialogs, sheets). Never add `border` or another shadow on top.
- Focus is one rule in `globals.css`: a 2px `ring` outline on `:focus-visible`. Don't add `outline-none` or `focus-visible:ring-*` to controls.
- Avatars: people are circles with a gradient from their id (`AvatarFallback seed`), bots and workspaces are rounded squares (`rounded-[28%]`). No letters, no borders.
- Badges have `success`, `warning`, `info` and `destructive` tones, and buttons have a solid `success` variant, for joining a call and the like.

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
