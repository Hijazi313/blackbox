# Blackbox

**A flight recorder for AI agents.** Blackbox is being built as a proxy between an AI agent and its tools: first to record requests and responses, then to support replay and safety policies in later releases.

> **Status:** Early development. The core event schema, header redaction, protocol-era detection, fake server, and local recorder are implemented. The proxy and CLI are not implemented yet; Blackbox cannot record live agent traffic end to end today.

## Why Blackbox?

Agents take actions by calling tools: searching, editing files, sending messages, or changing data. The [Model Context Protocol](https://modelcontextprotocol.io/) (MCP) is a standard for connecting agents to tools. When a tool call goes wrong, it helps to know what the agent sent and what the tool returned.

Blackbox is intended to observe that exchange:

```text
Agent (MCP client)  <-->  Blackbox  <-->  MCP server (tools)
```

## Release plan

| Release | Goal | Question |
| --- | --- | --- |
| **v1 Record** | Record calls and results faithfully | What happened? |
| **v2 Replay** | Serve recorded tool results and compare runs | Can I reproduce it and test a fix? |
| **v3 Guard** | Add policies, limits, and other safeguards | Can I prevent it for many users? |

The v2 and v3 plans are outlines, not implemented features. See [SPEC.md](SPEC.md) for scope and [the setup plan](docs/SETUP-PLAN.md) for milestone details.

## What exists today

- A Zod-validated event schema, case-insensitive sensitive-header redaction, and per-message protocol-era detection with evidence and an `unknown` result for ambiguous cases.
- A JSONL recorder and reader: one JSON object per line, serialized appends, exclusive run-file creation, restricted creation permissions, and line-numbered errors for corrupt or truncated records.
- A fake MCP server with a `greet` tool, direct tests, and a sanitized captured session.

The recorder accepts already-built events; it does **not** redact them. Integrating redaction and fail-open recording into the relay is planned for M6. Replay, policy enforcement, and a user-facing CLI are not available yet.

## Design principles

- **Relay raw, parse to observe.** The planned proxy forwards message bodies untouched and parses a copy for recording. Streaming responses must be forwarded without waiting for the complete response.
- **Fail open.** In v1, a recording failure should not break the tool call. This behavior is planned for M6.
- **Keep the core pure.** `packages/core` contains logic without file or network I/O; the recorder handles local files separately.
- **Validate at boundaries.** Validate incoming data rather than trusting its shape. Protocol-era detection is evidence about individual messages, not a guarantee about a whole conversation.
- **Keep decisions visible.** Trade-offs and conditions for revisiting them live in [docs/decisions](docs/decisions/).

## Roadmap

- [x] **M0–M3:** protocol research, workspace, fake server, core schema and redaction
- [x] **M4:** local recorder and reader
- [ ] **M5:** directly tested streaming fixture, then transparent HTTP relay
- [ ] **M6:** connect recording to the relay, with redaction and fail-open behavior
- [ ] **M7:** CLI and MCP Inspector check
- [ ] **v2:** replay and run comparison
- [ ] **v3:** policies, safeguards, and multi-user deployment

## Getting started (development)

The project pins Node.js **26.13.1** in [`.nvmrc`](.nvmrc) and pnpm **11.29.0** in `package.json`. Install [nvm](https://github.com/nvm-sh/nvm), then run from the repository root:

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

```text
packages/
  core/        Event schema, redaction, and era detection (no I/O)
  recorder/    Local JSONL writer and reader
  proxy/       HTTP relay placeholder
  cli/         CLI placeholder
fixtures/
  fake-server/ Predictable MCP server for tests
  sessions/    Sanitized captured sessions
docs/
  decisions/   Recorded design choices
  SETUP-PLAN.md
SPEC.md        Release scope and requirements
AGENTS.md      Agent workflow and engineering rules
CONTRIBUTING.md
```

## Security and privacy

Local recordings contain **raw request and response bodies** for future replay. Bodies, tool arguments, and URL query strings can contain secrets. Treat recordings as sensitive; do not commit or share them. `recordings/` at the repository root is gitignored, but other output directories are not automatically protected.

The recorder creates a new output directory with mode `0700` and a run file with mode `0600`, subject to the operating system and umask. It does not change permissions on an existing directory; its parent must already exist. Callers must provide a private directory and redact sensitive headers before passing events to the recorder. A redacted export is a future separate view. See [decision 0003](docs/decisions/0003-event-record.md) and [decision 0009](docs/decisions/0009-recorder.md).

The intended v1 proxy is an observation tool, not a security boundary. Blocking or changing tool calls is outside v1.

## Contributing

Blackbox is built in small, verified milestones with human review. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and the Git workflow, and [AGENTS.md](AGENTS.md) for the mentor and engineering rules.

## References

- [MCP specification](https://modelcontextprotocol.io/specification/)
- [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/)
