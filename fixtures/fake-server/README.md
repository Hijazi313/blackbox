# Fake MCP server

This fixture is a controlled MCP server for developing and testing Blackbox. A fixture is test equipment: it gives us predictable behavior to compare before and after inserting the proxy.

```text
Client → Blackbox → fake server
       ←          ← "Hello, Hamza!"
```

The `greet` tool accepts a name and returns `Hello, <name>!`. It performs no external work, but uses the real MCP TypeScript SDK over local HTTP. Keeping it in the monorepo lets the fixture and proxy evolve together; tests need neither an AI model nor an external service.

## Run

From the repository root, after installing dependencies:

```sh
pnpm build
pnpm --filter @blackbox/fake-server start
```

The server listens at `http://127.0.0.1:3000/mcp`. Stop it with Ctrl+C. Run `pnpm test` from the root to exercise it automatically; the tests choose an available local port.

## Scope and limits

- It accepts the modern `2026-07-28` protocol and rejects legacy initialization. It does not test legacy sessions.
- It returns JSON for the simple tool call. The SDK's JSON response mode drops mid-call notifications; this fixture does not emit them. It does not establish that the proxy handles streaming or notifications.
- Its tests call the server directly and check a successful greeting and legacy rejection. They do not yet test the proxy, recording, redaction, or byte-identical forwarding.
- The predictable greeting makes comparisons repeatable, but does not model the changing data, failures, or credentials of a real service.
