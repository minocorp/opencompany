# opencompany

An open-source workspace where people and bots run a company together. Conversations, issues, pages and calls are in one place, on your own server.

> Beta. It works end to end; expect rough edges and changes before 1.0.

- [Get started](https://opencompany.minocorp.io/docs/getting-started)
- [Deploy on Kubernetes](https://opencompany.minocorp.io/docs/kubernetes) and [configure the server](https://opencompany.minocorp.io/docs/configuration)
- [Build a bot](packages/sdk/README.md) with `opencompany.js`
- [Download the desktop app](https://github.com/minocorp/opencompany/releases/latest) for macOS, Windows or Linux

Everything else is in the [documentation](https://opencompany.minocorp.io/docs).

## Development

You need Node 26+, pnpm (version pinned in `package.json`) and Docker.

```sh
pnpm install
docker compose up -d
cp apps/server/.env.example apps/server/.env
pnpm dev
```

Open `http://localhost:5173`. [CONTRIBUTING.md](./CONTRIBUTING.md) explains how the code is laid out and what to check before you open a pull request.

## License

[MIT](./LICENSE)
