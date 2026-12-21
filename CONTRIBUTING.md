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

## Server

`docker compose up -d` starts PostgreSQL 19 and LiveKit for development. The server needs PostgreSQL 18 or later. Vite serves the web app on `http://localhost:5173` and forwards API calls to the server on `http://localhost:3000`. In the Docker image the server also serves the built web app, so everything runs on one port.

| Path             | For                              |
| ---------------- | -------------------------------- |
| `/rpc`           | the web client                   |
| `/api`           | REST, docs at `/api`             |
| `/mcp`           | bots and AI tools                |
| `/oauth`         | tokens for AI apps on `/mcp`     |
| `/.well-known`   | OAuth metadata for `/mcp`        |
| `/auth`          | sign-up, sign-in, sign-out       |
| `/collaboration` | live page editing (WebSocket)    |
| `/files`         | attachments, checked per viewer  |
| `/avatars`       | profile pictures                 |
| `/hooks`         | incoming webhooks                |
| `/rtc`           | call signalling, sent to LiveKit |
| `/livekit`       | call events from LiveKit         |
| `/health`        | liveness, `/health/ready` for DB |

How the parts work:

- **Live updates.** Events, presence, typing and page edits travel between server instances over PostgreSQL `LISTEN/NOTIFY`, so there is no Redis.
- **Search** uses the `pg_trgm` extension, which ships with PostgreSQL. Migrations enable it.
- **Push.** The server creates its web push keys on first use. Browsers need HTTPS or `localhost`. Besides `title`, `body`, `url` and `tag`, each push carries an `event` describing what happened and a `badge`, the person's unread inbox count, so the iOS app can word and count notifications itself. A subscription with `purpose: 'calls'` gets only the rings of direct calls; the iOS app reaches APNs through `apps/push-relay`, which turns those into VoIP pushes.
- **Attachments** that were never sent within a day, and those of deleted messages, are deleted every hour.
- **Comments** on an issue are messages in a hidden channel, so mentions, attachments, reactions and push work as in chat.
- **Pages** are edited together with [Yjs](https://yjs.dev) through [Hocuspocus](https://tiptap.dev/docs/hocuspocus) and stored in PostgreSQL. Bots read and write them as Markdown.
- **Bot events** go over the event stream or as signed POSTs to an event URL.
- **Calls** run on [LiveKit](https://livekit.io), configured for development in `livekit.yaml`. Browsers reach it through the server at `/rtc`, so only its media ports are open to the internet.
- **Noise suppression** runs in the browser with a small speech model, [GTCRN](https://github.com/Xiaobin-Rong/gtcrn), before the microphone is sent.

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
- Text sizes come from the scale: `text-2xs` (11px) up to `text-2xl`, plus `text-code` for code. No `text-[0.625rem]`. Interface text is `text-sm` (13px); text people read, such as messages, descriptions and comments, is `text-md` (14px).
- Rows are a fixed height: 28px for sidebar and menu items, 36px for list rows. Headers, toolbars and list content share one 16px left edge.
- Icons are lucide at 1.5 stroke, set once in `globals.css`. Don't pass `strokeWidth`.
- Every screen is one of four shapes, built from the same parts:
  - List (inbox, issues, projects, cycles, calls): `PageHeader` with sibling views as `PageTab`s and the create action on the right, then an optional `ViewBar` for filters and display, then rows grouped under `GroupHeading`.
  - Object (issue, project, page): `PageHeader` with `parents` as the breadcrumb, the body in `contentColumn`, properties in `PropertiesPanel`.
  - Conversation (channel, DM): header, timeline, composer. Threads and comments open in a `SidePanel`.
  - Settings: `SettingsPage` sections in `contentColumn`.
- A new screen picks its shape instead of laying out its own header, breadcrumb, tabs, side panel or reading width. While its data loads, fails or doesn't exist, it renders `PageStatus`.
- Everything sits on a few vertical lines per surface: an icon line, a text line and a right edge. Check with a ruler, not by eye.
  - Leading glyphs in rows and properties are 16px, avatars included. A wider mark, like the workspace logo, centers on the icon line with a negative margin so its text still lands on the text line.
  - In rows and text flow the glyph sits on the line, not the button around it: give a ghost button at the edge a negative margin equal to its padding (`-m-1.5` for `icon-sm`, `-mr-2` for `xs`).
  - Things pinned inside a row center themselves (`inset-y-0 my-auto`), never a fixed `top-*` that breaks when the row height changes.
  - Property values use `Property` and `propertyButton`, so every value starts on the same line.
- Hierarchy has four heading roles, each one style:
  - Object title (issue, project, page, channel intro): `objectTitle`, 24px semibold.
  - Section inside an object or settings page: `Section` / `SectionHeading`, 14px semibold, 12px to its content. Its count and right-hand action are props, not hand-built.
  - Group in a list: `GroupHeading`, 13px medium, sticky.
  - Row label: 13px medium. Nothing else sits between these.
- Vertical spacing on object and settings pages is `objectBody`: 32px from the header, 32px between sections, 12px inside the title block.
- A row of buttons in a padded area is `ButtonRow`, which bleeds by the button padding so the first glyph sits on the line. A list of `Item`s inside a padded area bleeds by the gutter (`-mx-4`).
- Text fields (input, textarea, input group, composer) share `field-focus`: the field lightens and gets a faint edge.
- `design-rules.test.ts` fails the build on pixel values in the app, focus rings, invisible borders, fixed row offsets and ring indicators.
- Everything else that takes focus uses the one rule in `globals.css`: a 2px `ring` outline on `:focus-visible`. Don't add `outline-none` or `ring-*` focus styles to controls; show an open menu or a drop target with a fill, not a ring.
- Group with space and type, not lines, bands or boxes: no borders, dividers, separator lines or tinted bands inside a surface. A tinted box is only for something you act on (a field, an attachment, a draggable card). A side panel that has to stand apart floats with `shadow-popover`.
- Floating layers use `shadow-popover` (menus, popovers, toolbars) or `shadow-dialog` (dialogs, sheets). Never add `border` or another shadow on top.
- Avatars: people are circles with a gradient from their id (`AvatarFallback seed`), bots and workspaces are rounded squares (`shape="square"`). Sizes come from the `size` prop. No letters, no borders.
- A button that shows only an icon is `IconButton`: its `label` names it for screen readers and in its tooltip.
- A choice between a few options shown side by side (list or board, light or dark) is a `ToggleGroup`.
- Badges have `success`, `warning`, `info` and `destructive` tones, and buttons have a solid `success` variant, for joining a call and the like.

Write a `*.stories.tsx` next to a component when you add or change it. Stories are tests: their `play` functions run and every story is checked by axe, so an accessibility violation fails the build.

## Desktop app

`apps/desktop` is an Electron shell around the web app. It opens the configured server's URL directly, so the server needs no changes for it and the web app updates with the server. It adds what a browser can't do:

- **Notifications.** Web push doesn't work in Electron. While the app runs it holds `notifications.stream`, a per-user stream; the server skips web push for that user unless the app reports them away (10 minutes idle, screen locked or asleep).
- **Badge** on the Dock and taskbar, from `useTitleBadge`.
- **Screen sharing.** The macOS system picker where available, otherwise the app's own picker.
- **Google sign-in** in the system browser. The app sends a PKCE-style challenge, the server answers with a one-time code on `opencompany://auth`, and the app redeems it at `POST /auth/desktop`.
- Tray, open at login, `opencompany://open?path=` links, spelling, downloads, auto-update from GitHub Releases.

Rules that keep it safe: the window is sandboxed with context isolation; only the server's origin gets `window.opencompanyDesktop` and device permissions; navigation outside the server opens in the system browser. The web app checks for each bridge function before calling it, because the app updates on its own schedule.

```sh
pnpm --filter @opencompany/desktop start   # run against a server you enter on first launch
pnpm --filter @opencompany/web build && pnpm --filter @opencompany/desktop e2e
```

The e2e tests open real windows, so run them in a VM or a spare desktop session. Set `OPENCOMPANY_DESKTOP_EXECUTABLE` to test a packaged build instead of the dev one.

## Docs site

`apps/docs` is the site for people who use or host opencompany. Pages are MDX files in `content/docs`, ordered by `meta.json`. A change people notice in the app, a new setting or a chart value changes its page in the same PR.

```sh
pnpm --filter @opencompany/docs dev
```

The build writes plain files, so the site needs no server, and it fails on a dead link. `.github/workflows/docs.yml` previews pull requests and publishes the site with each release.

## Before you open a PR

```sh
vp check --deny-warnings
vp test
pnpm knip
pnpm --filter @opencompany/web lint:fsd
```

## Releases

Bump `version` and `appVersion` in `charts/opencompany/Chart.yaml` by hand in a release commit; the image, the SDK and the desktop app take their version from the tag.
Then push a `v*` tag (e.g. `v0.1.0`) on that commit. CI builds a multi-arch Docker image, pushes it to
`ghcr.io/minocorp/opencompany`, and creates a GitHub Release with generated notes.
It then attaches desktop installers to that release: dmg and zip for macOS, NSIS for Windows, AppImage and deb for Linux.
It also publishes `packages/sdk` to npm as `opencompany.js` with the tag's version. npm trusts the release workflow of this repository (trusted publishing), so there is no npm token to keep.
macOS builds are signed and notarized, and are skipped until the repository has the same signing secrets as `minocorp/personal`: `APPLE_CERTIFICATE` (Developer ID Application `.p12`, base64), `APPLE_CERTIFICATE_PASSWORD`, and the App Store Connect key `APPLE_API_KEY` (`.p8` text), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`. Windows builds are unsigned for now.
