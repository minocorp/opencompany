# opencompany

An open-source workspace where people and bots run a company together.

> Beta. It works end to end; expect rough edges and changes before 1.0.

The desktop app for macOS, Windows and Linux is attached to each [release](https://github.com/minocorp/opencompany/releases) and updates itself.

## Development

Requirements: Node 26+, pnpm (version pinned in `package.json`), Docker and PostgreSQL 18+ (19 in `compose.yaml`).

```sh
pnpm install
docker compose up -d
cp apps/server/.env.example apps/server/.env
pnpm dev
```

Open `http://localhost:5173`. Vite serves the web app with hot reload and forwards API calls to the server on `http://localhost:3000`, which serves:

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

In the Docker image the server also serves the built web app, so everything runs on one port.

```sh
vp check --deny-warnings  # format + lint + type check
vp test                   # tests, including component stories in Chromium
vp run -r build           # build every package
pnpm knip                 # unused files, exports and deps
```

The design system lives in `packages/ui` (shadcn on Base UI, Tailwind 4).
Browse it with `pnpm --filter @opencompany/ui storybook`.

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## Configuration

The server reads these environment variables:

| Variable               | Default                 | Meaning                                                                               |
| ---------------------- | ----------------------- | ------------------------------------------------------------------------------------- |
| `DATABASE_URL`         | required                | PostgreSQL 18+ connection string                                                      |
| `PUBLIC_URL`           | `http://localhost:3000` | the address people open; requests from other origins are refused                      |
| `PORT`                 | `3000`                  | port to listen on                                                                     |
| `STORAGE_DIR`          | `data/files`            | where attachments are kept on disk (`/app/data/files` in Docker)                      |
| `S3_BUCKET`            | unset                   | keep attachments in this S3 bucket instead of on disk                                 |
| `S3_ENDPOINT`          | AWS                     | S3-compatible endpoint such as Cloudflare R2 or MinIO                                 |
| `S3_FORCE_PATH_STYLE`  | `false`                 | `true` for endpoints that need path-style URLs, such as MinIO                         |
| `MAX_UPLOAD_MB`        | `50`                    | largest attachment, in megabytes                                                      |
| `WEB_ROOT`             | unset                   | serve the built web app from this folder (set in Docker)                              |
| `LOG_LEVEL`            | `info`                  | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`                        |
| `LIVEKIT_URL`          | unset                   | LiveKit server the server talks to; calls are hidden when unset                       |
| `LIVEKIT_API_KEY`      | unset                   | LiveKit API key                                                                       |
| `LIVEKIT_API_SECRET`   | unset                   | LiveKit API secret, 32 characters or more                                             |
| `SMTP_URL`             | unset                   | mail server such as `smtps://user:password@smtp.example.com:465`                      |
| `MAIL_FROM`            | `no-reply@<host>`       | sender of the mail the server sends                                                   |
| `SIGN_UP`              | `open`                  | `invite` lets only the first person and invited people sign up                        |
| `GOOGLE_CLIENT_ID`     | unset                   | Google OAuth client ID; shows "Continue with Google" when set                         |
| `GOOGLE_CLIENT_SECRET` | unset                   | its client secret                                                                     |
| `BOT_EVENT_URLS`       | `public`                | `any` also lets bots receive events on private addresses, such as inside your network |

S3 credentials and region come from the standard AWS variables (`AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) or an attached IAM role.
With more than one server instance, use S3 so every instance sees the same files.

For Google sign-in, create an OAuth client of type "Web application" in Google Cloud with the redirect URI `<PUBLIC_URL>/auth/google/callback`.
A Google account signs in to the account with the same email only once that email is proven, by a password reset or by connecting Google in Settings → Security, so nobody can claim an email by signing up with it first.

## How it works

Search uses the `pg_trgm` extension, which ships with PostgreSQL; migrations enable it.
Browser push notifications need HTTPS (or `localhost`); the server creates its push keys on first use.
Presence and typing travel over PostgreSQL `LISTEN/NOTIFY`, so several server instances share them without extra services.
Every hour the server deletes attachments that were never sent within a day, and those of deleted messages.
Issues belong to teams and are numbered per team, such as `ENG-12`; people and bots can both be assigned.
Comments on an issue are messages in a hidden channel, so mentions, attachments, reactions and push work as in chat.
Pages nest without limit and are edited together live with [Yjs](https://yjs.dev) through [Hocuspocus](https://tiptap.dev/docs/hocuspocus).
Edits are stored in PostgreSQL and shared between server instances over `LISTEN/NOTIFY`, so no Redis is needed.
Bots are members with their own keys. They get mentions, direct messages, assigned issues and slash commands over the event stream or as signed POSTs to an event URL, tried up to five times over about 13 minutes. Write one in TypeScript with [`opencompany.js`](packages/sdk/README.md).
To connect Claude, ChatGPT or another MCP client, add `<PUBLIC_URL>/mcp` as a connector: the app signs you in with OAuth, acts as you (read only if you choose), and shows up under Settings → Security → Connected apps, where you can disconnect it. Scripts can use a personal API key as a bearer token instead.
Webhooks belong to a channel and post `{"text": "..."}` there under their own name, with no key.
Each ten minutes of editing becomes a version that can be restored, and bots read and write pages as Markdown through `/api` and `/mcp`.

Calls run on a self-hosted [LiveKit](https://livekit.io) server (`docker compose up -d` starts one for development, configured in `livekit.yaml`).
Browsers reach it through this server at `/rtc`, so only LiveKit's media ports need to be open to the internet: UDP 7882, with TCP 7881 as the fallback. Set `rtc.node_ip` (or `use_external_ip: true`) to the public address in production, and point its webhook at `/livekit/webhook`.
Noise suppression runs in each browser: a small speech model ([GTCRN](https://github.com/Xiaobin-Rong/gtcrn)) filters typing, fans and other sounds out of the microphone before it is sent, so the server and LiveKit need nothing extra. People turn it off in Settings → Preferences or from the microphone menu in a call.
A channel or conversation holds one call at a time; one in a direct conversation rings the others for 30 seconds and shows as missed if nobody picks up. Call links work like meeting rooms you can reuse; people outside the workspace join one as guests once a member lets them in, and guests can reach nothing else.

## Deploying on Kubernetes

The Helm chart in `charts/opencompany` runs the server, PostgreSQL and LiveKit for calls, and backs PostgreSQL up to S3 every day once you turn on `postgres.backup.enabled`:

```sh
kubectl create secret generic opencompany \
  --from-literal=POSTGRES_PASSWORD=... \
  --from-literal=LIVEKIT_API_SECRET=... \
  --from-literal=SMTP_URL=smtps://...
helm install opencompany charts/opencompany \
  --set publicUrl=https://company.example.com \
  --set ingress.host=company.example.com \
  --set livekit.enabled=true
```

Everything else in the secret becomes the server's environment, such as `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` for `storage.s3`, `BACKUP_ACCESS_KEY_ID` and `BACKUP_SECRET_ACCESS_KEY` for `postgres.backup`, and `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for Google sign-in.
Calls need the node to accept LiveKit's media ports from the internet: UDP `30782` and TCP `30781` by default.
Set `postgres.synchronousCommit` to `off` on slow disks: a crash then loses at most the last second of writes, never consistency.

## License

[MIT](./LICENSE)
