# 0001: Relay HTTP as raw streams
Date: 2026-11-29
Question: How should Blackbox forward MCP HTTP traffic without changing its messages?
Options:
- Node HTTP streams: preserve bytes and duplicate headers while exposing connection lifecycle, at the cost of managing HTTP details explicitly.
- MCP SDK client and server classes: understand protocol messages but deserialize and reconstruct traffic, risking fidelity and era-specific behavior.
- Undici: provides an HTTP client, but a second HTTP stack and its header abstractions add complexity for byte-faithful proxying.
Choice: Use Node's HTTP and HTTPS clients and streams, with a copy-only observer, without parsing the relayed bodies.
Why: Stream pipelines apply backpressure while preserving response bytes and support request-scoped SSE and legacy traffic. Observer failures must not interrupt the exchange.
HTTP details: Strip hop-by-hop headers and any headers nominated by Connection in both directions. Rewrite Host to the upstream authority; do not add X-Forwarded headers. These are necessary HTTP intermediary transformations, not byte-for-byte preservation of the entire wire encoding.
Listener protection: Blackbox separately checks Host and present Origin values against loopback and an optional allowlist. This is Blackbox's own local listener protection, not a forwarded MCP message or an upstream authentication mechanism.
Observer errors: Observer callbacks are isolated from the HTTP exchange. Before emitting `end`, `finish()` waits for already-dispatched async observer promises to settle up to `observerDrainTimeoutMs` (default 1000 ms, unreffed timer) so `observerErrors` is deterministic at `end` without stalling indefinitely on a hung observer; any rejection settling after that deadline is not included in `end.observerErrors`.
What would change it: Evidence that Node's HTTP APIs cannot preserve required end-to-end semantics, that another transport is needed, or that operational requirements demand different timeout and security policies.
Status: accepted
