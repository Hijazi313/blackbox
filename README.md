# Blackbox

Blackbox is an MCP proxy for recording tool traffic. The workspace is a skeleton; proxy behavior is not implemented yet.

The project pins Node.js 26.13.1 in `.nvmrc` and pnpm 11.29.0 in `package.json`.
Install [nvm](https://github.com/nvm-sh/nvm) and run the following from the repository root:

```sh
nvm install
nvm use
npm install --global pnpm@11.29.0 # once for this Node installation
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm test
```

Run `nvm use` when entering the repository in a new shell. CI reads the same `.nvmrc`.
The tests include a core smoke test and direct HTTP checks against the fake MCP server.
When updating Node, update `.nvmrc` and the `engines.node` field together, then rerun the checks.

To run the modern-only fake server after building, use `pnpm --filter @blackbox/fake-server start`. It listens on `127.0.0.1:3000/mcp` and exposes a `greet` tool.
