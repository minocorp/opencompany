# opencompany

An open-source workspace where people and agents run a company together.

> Early stage. Nothing to use yet.

## Development

Requirements: Node 24.11+ and pnpm (version pinned in `package.json`).

```sh
pnpm install     # installs deps and git hooks
vp check         # format + lint + type check
vp test          # tests
vp run -r build  # build every package
pnpm knip        # unused files, exports and deps
```

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE)
