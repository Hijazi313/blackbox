Follow `AGENTS.md`: Brief, Build, Verify, Debrief, then stop for confirmation at every checkpoint.

## Decision file template (`docs/decisions/0000-template.md`)

```
# NNNN: <title>
Date:
Question:            what are we deciding?
Options:             at least two, one line each, with the main cost of each
Choice:
Why:                 the reasoning, in plain words
What would change it: the evidence that would make us reverse this
Status:              proposed | accepted | superseded by NNNN
```

## Milestones

**M0: Verify the ground (no code).**
Check current MCP spec, TypeScript SDK v2 docs and npm versions. Report what you confirmed, what differs from `SPEC.md` section 2, and what is unverified. Propose corrections to the spec. Teach: what "stateless MCP" means and why it matters for a proxy.
Checkpoint: human approves the corrected facts.

**M1: Workspace skeleton.**
pnpm workspace, `tsconfig.base.json` (strict, ESM), empty packages with build scripts, Vitest, linter, `.gitignore`, `README.md` stub, CI workflow running build, lint, test. Create `docs/decisions/0000-template.md` and `0002-sdk-and-versions.md`.
Teach: why a monorepo, why logic is separated from transport.
Checkpoint: CI green.

**M2: Fake MCP server fixture.**
`fixtures/fake-server`: a minimal modern-era server with one or two simple tools, started by a script. Test it directly. Teach: what a real tool call looks like on the wire; show an actual request and response.
Checkpoint: human sees a real raw call and response.

**M3: Core types and redaction.**
Event schema in zod, redaction function, era detection helper. Unit tests including nasty cases (mixed-case headers, missing body, invalid JSON).
Era-detection notes: modern wire results have `resultType`; modern errors include `-32020` (header mismatch), `-32021` (missing client capability), and `-32022` (unsupported protocol version). Treat these as evidence, not conclusive proof of an entire conversation's era: a modern discovery probe can precede legacy fallback, errors can signal rejection, and unknown or custom messages may be ambiguous. Never let classification alter relaying.
Teach: why validate at the boundary, why redaction is tested first.
Decision: `0003` event record vs OpenTelemetry, and what a "run" is.
Checkpoint: tests pass, decision 0003 accepted.

**M4: Recorder.**
Append-only JSONL writer and reader. Test concurrent appends and the unwritable-path failure.
Teach: why append-only, what could corrupt a log, when to move to SQLite.
Checkpoint: tests pass.

**M5: Transparent relay.**
Prerequisite before M5: add a streaming tool or response to the fake server using `text/event-stream`, and test it directly. The fixture currently uses JSON response mode, which warns that mid-call notifications are dropped; the streaming fixture must deliver and directly test a mid-call notification before the final result. The relay must then be tested against that stream without buffering the whole response before forwarding it.
Pair responses within an HTTP exchange, not by JSON-RPC ID alone.
HTTP proxy that forwards and returns unchanged, no recording yet. Prove byte-identical bodies and status through the proxy against the fake server.
Teach: what "faithful" means and why headers like `Host` and hop-by-hop headers need care. Decision `0001` relay style.
Checkpoint: identity test passes, decision 0001 accepted.

**M6: Wire recording into the relay.**
One event per call, fail-open on recorder errors, redaction applied. Test the criteria in SPEC section 7.
Teach: failure modes, why recording must never break the call.
Checkpoint: all of SPEC section 7 items 1 to 6 pass.

**M7: CLI and Inspector check.**
`blackbox start` and `blackbox show <run>` (pretty-print a run). Connect the MCP Inspector through the proxy **[verify the current command]**.
Teach: reading a real trace end to end.
Checkpoint: human reads a real recorded session and explains it back in their own words.

After M7, stop. Setup plus v1 is complete. Do not start v2 until the human asks and a v2 spec revision is written.
