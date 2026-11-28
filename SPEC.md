Status: draft v0.1 (written Nov 2026). Verify every external fact marked **[verify]** against official docs before relying on it.

## 1. What Blackbox is

A proxy that sits between an AI agent and its MCP servers.

```
Agent (MCP client)  <-->  Blackbox  <-->  MCP server (tools)
```

MCP (Model Context Protocol) is the standard way agents call tools. Blackbox sees every message passing through, so it can record, replay and guard them.

Three releases, each answering a bigger question:

| Release   | Job                                                                              | Question it answers                |
| --------- | -------------------------------------------------------------------------------- | ---------------------------------- |
| v1 Record | Log every call and result faithfully                                             | What happened?                     |
| v2 Replay | Re-run a recorded session with tool results served from the recording, diff runs | Can I reproduce it and test a fix? |
| v3 Guard  | Policy rules, prompt-injection checks, limits, multi-tenant, scalable deployment | Can I prevent it for many users?   |

This spec details setup plus v1. v2 and v3 are outlined only; they get their own spec revision when reached.

## 2. Protocol facts to build on **[verify all]**

- Spec revision 2026-07-28 made the protocol stateless: no `initialize` handshake, no `Mcp-Session-Id`. Each request carries its protocol version and client capabilities in `_meta`; client info is recommended, not required. Servers advertise capabilities via `server/discover`, which clients need not call first.
- Two "eras" exist: **legacy** (2025-11-25 and earlier, handshake and optional HTTP session ID) and **modern** (2026-07-28 and later). Real servers may speak either.
- Modern HTTP requests carry headers such as `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`.
- TypeScript SDK v2 is stable and supports stateless MCP. Its packages include `@modelcontextprotocol/server`, `@modelcontextprotocol/client` and separate thin adapters `@modelcontextprotocol/node` and `@modelcontextprotocol/express`. The old `@modelcontextprotocol/sdk` is the 1.x legacy line. Do not use 1.x.
- Tooling needs Node 20+ and zod 4.
- Docs: https://ts.sdk.modelcontextprotocol.io/v2/llms.txt, https://modelcontextprotocol.io/specification/latest.md
- Re-check current versions from npm at install time and record exact installed versions in `docs/decisions/0002-sdk-and-versions.md`.

## 3. Architecture principles

1. **Relay raw, parse to observe.** The proxy forwards message bodies untouched. It parses a copy only to record. It never rebuilds messages through the SDK's high-level server/client classes in the relay path. (Reason: fidelity and era-independence. Revisit if byte-faithful relay proves impractical.)
2. **HTTP first, stdio second.** v1 targets Streamable HTTP. A stdio wrapper is a late v1 add-on.
3. **Own event record is the source of truth.** Events carry full payloads (needed for replay). An OpenTelemetry export is a separate, redacted view. OTel content capture is opt-in by convention, so it cannot be the store.
4. **Storage grows with need.** v1 append-only JSONL. v2 SQLite. v3 Postgres only if multi-user sharing truly requires it.
5. **Core is pure.** `packages/core` has no I/O.
6. **Fail open in v1.** If recording fails, the call still goes through and the failure is logged. (Guard in v3 may choose fail-closed per rule.)

## 4. Repository layout

```
blackbox/
  AGENTS.md
  SPEC.md
  README.md
  package.json            pnpm workspace root
  pnpm-workspace.yaml
  tsconfig.base.json      strict, ESM
  .github/workflows/ci.yml
  packages/
    core/                 event schema (zod), message helpers, redaction, no I/O
    recorder/             append-only JSONL writer/reader
    proxy/                HTTP relay, calls recorder
    cli/                  `blackbox start`, `blackbox show <run>`
  fixtures/
    fake-server/          tiny MCP server, one or two tools, modern era
    sessions/             sample recorded sessions
  docs/
    SETUP-PLAN.md
    decisions/            0000-template.md and numbered decision files
```

Tooling: pnpm, TypeScript strict, ESM, Vitest, ESLint or Biome (pick one, record why), zod 4.

## 5. v1 specification (Record)

### Behavior

- `blackbox start --target <url> --port <n> --out <dir>` starts a proxy on `127.0.0.1:<port>`.
- Every HTTP request to the proxy is forwarded to `--target` with method, path, body and relevant headers preserved. The response is returned unchanged (status, headers, body).
- For each request/response pair, append one event to the run file.
- Streaming responses (if the target streams) must be relayed without buffering the whole response. Record the assembled result after completion. If streaming proves complex, stop and discuss in a decision file.

### Event record (draft, refine in decision 0003)

```
{
  v: 1,
  runId, seq,                 // run = one proxy process lifetime or one client conversation; decide in 0003
  ts, durationMs,
  request:  { method, path, headers (redacted), body },
  response: { status, headers (redacted), body },
  rpc: { era: "modern"|"legacy"|"unknown", method, name?, id? },   // parsed copy, best effort
  error?: { kind, message }
}
```

Parsing failures must never break relaying. Unknown fields are preserved in `body`.

### Redaction

Remove or mask `Authorization`, `Cookie`, `Set-Cookie`, and any header name containing `token` or `key` (case-insensitive) before writing. Redaction lives in `packages/core` and is unit tested.

### Non-goals for v1

Replay, blocking or modifying messages, UI, multi-user, auth on the proxy itself, remote deployment.

## 6. v2 and v3 outline (not for building now)

- **v2:** replay mode serves tool results from a recorded run; deterministic matching rules for requests; run diffing; SQLite; handling of non-deterministic fields (ids, timestamps).
- **v3:** policy engine (allow/deny per tool, step and cost limits), injection screening of tool results, OTel export with trace context (`traceparent` in `_meta`) **[verify]**, multi-tenant, stateless horizontal deployment.

## 7. Acceptance criteria (setup plus v1)

1. `pnpm install && pnpm build && pnpm test && pnpm lint` pass locally and in CI.
2. `fixtures/fake-server` answers a `tools/call` correctly when called directly.
3. The same call through the proxy returns a byte-identical body and the same status.
4. A JSONL run file contains one correct event per call; secrets are redacted.
5. If the recorder fails (simulate with an unwritable path), the call still succeeds.
6. At least three decision files exist: relay style (0001), SDK and versions (0002), event record vs OpenTelemetry plus storage (0003).
7. The MCP Inspector can connect to the fake server through the proxy and list tools **[verify]**.
