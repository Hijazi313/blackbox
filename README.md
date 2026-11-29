# Blackbox

**A flight recorder for AI agents.** Blackbox sits between an AI agent and the tools it calls, records every request and response, and (in later releases) replays sessions and enforces safety policies.

> **Status:** early development. The foundation and the recorder are built. The transparent proxy and the CLI are in progress. See the [roadmap](#roadmap).

---

## Why Blackbox?

AI agents don't just chat. They take actions: searching, editing files, sending messages, changing data. They do this by calling external tools, usually through the [Model Context Protocol](https://modelcontextprotocol.io) (MCP), the open standard for connecting agents to tools.

When an agent misbehaves, it is hard to answer basic questions:

- What exactly did the agent ask the tool to do?
- What did the tool return?
- Can I reproduce this and test a fix?
- Can I stop it from happening again?

Blackbox answers these by observing the one place all of that traffic passes through.

```
Agent (MCP client)  <-->  Blackbox  <-->  MCP server (tools)
```

## Release plan

| Release       | Job                                                                                            | Question it answers                |
| ------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------- |
| **v1 Record** | Log every call and result faithfully                                                           | What happened?                     |
| **v2 Replay** | Re-run a recorded session with tool results served from the recording; diff runs               | Can I reproduce it and test a fix? |
| **v3 Guard**  | Policy rules, prompt-injection checks, step and cost limits, multi-tenant, scalable deployment | Can I prevent it, for many users?  |

Each release gets its own spec revision before building starts. See [SPEC.md](SPEC.md).

## Design principles

- **Relay raw, parse to observe.** Message bodies are forwarded untouched. Blackbox parses a copy only to record it, so observing can never alter what the agent and the tool say to each other.
- **Recording never breaks the call.** In v1, if recording fails, the call still goes through (fail open), and failures are counted so gaps are visible.
- **Protocol-era aware.** MCP changed substantially in spec revision `2026-07-28`, which removes the `initialize` handshake and sessions. Real servers may speak either the legacy or the modern protocol, so Blackbox classifies each message individually and reports `unknown` when the evidence is weak, rather than guessing.
- **Pure core, I/O at the edges.** `packages/core` has no network or file access. It is easy to test and is reused unchanged by later releases.
- **Validate at the boundary.** Incoming data is validated with [zod](https://zod.dev) once, and everything after it can trust the shape.
- **Local-first and private by default.** The server binds to `127.0.0.1`. Recordings are stored with restricted permissions (`0600` files, `0700` directories).
- **Decisions are written down.** Each choice that could reasonably go another way is recorded, with what would change it, in [docs/decisions](docs/decisions/).

## Current capabilities

- Typed event schema, validated with zod
- Case-insensitive redaction of sensitive headers (`Authorization`, `Cookie`, `Set-Cookie`, and any header containing `token` or `key`)
- Per-message protocol-era detection (`legacy`, `modern`, `unknown`) that returns the evidence behind each label
- Append-only JSONL recorder: serialized concurrent appends, exclusive file creation, private file permissions, and a reader that reports corrupt or truncated lines without losing valid events
- Transparent HTTP relay: byte-identical request/response forwarding, SSE streaming with backpressure, hop-by-hop header stripping, and loopback `Host`/`Origin` listener protection
- A fake MCP server fixture for tests and captured sample sessions

## Roadmap

- [x] **M0** Verify protocol facts against the current MCP spec
- [x] **M1** Workspace skeleton and CI
- [x] **M2** Fake MCP server fixture and captured sample sessions
- [x] **M3** Core: event schema, redaction, era detection
- [x] **M4** Recorder: append-only JSONL, reader
- [x] **M5** Transparent HTTP relay (byte-identical forwarding, streaming responses)
- [ ] **M6** Wire recording into the relay (fail open, redaction applied)
- [ ] **M7** CLI (`blackbox start`, `blackbox show <run>`) and an MCP Inspector check
- [ ] **v2** Replay, request matching, run diffing, SQLite
- [ ] **v3** Policy engine, prompt-injection screening, OpenTelemetry export, multi-tenant, stateless deployment

The detailed plan lives in [docs/SETUP-PLAN.md](docs/SETUP-PLAN.md).

## Getting started (development)

Requirements: the Node.js version in [`.nvmrc`](.nvmrc) (26.x LTS) and the pnpm version pinned in `package.json`.

```sh
nvm install
nvm use
npm install --global pnpm@11.29.0 # once for this Node installation
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```

Run `nvm use` when entering the repository in a new shell. Build before testing because some tests use built packages. The fake-server tests require a temporary localhost port; they do not require an AI model or internet access. CI uses the same Node pin and runs these checks. When updating Node, update `.nvmrc` and `engines.node` together.

To run the modern-only fake server after building:

```sh
pnpm --filter @blackbox/fake-server start
```

It listens at `http://127.0.0.1:3000/mcp` and exposes a `greet` tool. See [its README](fixtures/fake-server/README.md) for its limits. Proxy and CLI usage instructions will be added when those features exist.

## Repository layout

```
packages/
  core/        Pure logic: event schema, redaction, era detection (no I/O)
  recorder/    Append-only JSONL writer and reader (file I/O)
  proxy/       Transparent HTTP relay
  cli/         Command-line interface (planned)
fixtures/
  fake-server/ Fake MCP server for tests
  sessions/    Sanitized captured sessions
docs/
  decisions/   Architecture decision records
  SETUP-PLAN.md
SPEC.md        Release scope and requirements
AGENTS.md      Rules for AI coding agents working in this repo
CONTRIBUTING.md
```

## Security and privacy notes

- Header redaction is applied before storage. **Request and response bodies are stored raw**, because replay needs them. Bodies, tool arguments, and URL query strings can contain secrets.
- Treat the local recordings directory as sensitive. Never commit or share it. A redacted export for sharing is planned as a separate view.
- Blackbox is an observability tool today, not a security boundary. Blocking unsafe actions arrives in v3.

## How this project is built

Blackbox is developed in small, verified milestones. An AI coding agent (Codex) implements each milestone under the rules in [AGENTS.md](AGENTS.md): brief, build, verify, debrief, then stop for human review. Every milestone is reviewed against the MCP specification and current documentation before it is approved. Decisions and trade-offs are recorded in [docs/decisions](docs/decisions/). See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow.

## References

- [MCP specification](https://modelcontextprotocol.io/specification/latest)
- [MCP 2026-07-28 release notes](https://blog.modelcontextprotocol.io/posts/2026-07-28/)
- [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/llms.txt)

## License

TODO: choose a license (for example MIT or Apache-2.0) and add a `LICENSE` file.

## Author

Built with ❤️ by **Hamza**, a full-stack engineer moving into AI engineering, learning how agent infrastructure really works by building it in the open.

- GitHub: [@Hijazi313](https://github.com/Hijazi313)
- LinkedIn: <!-- add your link -->
