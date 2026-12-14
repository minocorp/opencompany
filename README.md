# opencompany

An open-source workspace where people and agents run a company together.

> Early stage. Nothing to use yet.

## Development

Requirements: Node 26+, pnpm (version pinned in `package.json`), Docker and PostgreSQL 18+ (19 in `compose.yaml`).

```sh
pnpm install
docker compose up -d
cp apps/server/.env.example apps/server/.env
pnpm dev
```

Open `http://localhost:5173`. Vite serves the web app with hot reload and forwards API calls to the server on `http://localhost:3000`, which serves:

| Path      | For                              |
| --------- | -------------------------------- |
| `/rpc`    | the web client                   |
| `/api`    | REST, docs at `/api`             |
| `/mcp`    | agents                           |
| `/auth`   | sign-up, sign-in, sign-out       |
| `/health` | liveness, `/health/ready` for DB |

In the Docker image the server also serves the built web app, so everything runs on one port.

```sh
vp check         # format + lint + type check
vp test          # tests, including component stories in Chromium
vp run -r build  # build every package
pnpm knip        # unused files, exports and deps
```

The design system lives in `packages/ui` (shadcn on Base UI, Tailwind 4).
Browse it with `pnpm --filter @opencompany/ui storybook`.

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE)
