# 0003: Event record, run identity and export
Date: 2026-11-28
Question: What is the source of truth for recordings, and how are runs identified?
Options:
- Blackbox event record: retain complete local messages for future replay, with storage and privacy responsibility.
- OpenTelemetry spans alone: use common observability tools, but optional content capture and export limits make them unsuitable as the complete record.
Choice: Use versioned Blackbox events as the source of truth. A run is one proxy process lifetime; Blackbox assigns its own run ID, independent of `Mcp-Session-Id` (which modern MCP does not require).
Why: Local records retain raw bodies and redact headers only, supporting fidelity but potentially storing secrets in bodies and URL query strings. Treat local trace files as sensitive. Body redaction belongs to a future export view; OpenTelemetry is a separate redacted view, not the store. This decision does not implement either storage or export.
What would change it: One run ID per process mixes several clients using one proxy, a v3 concern; a need to group multiple process lifetimes into one run; or evidence that privacy requirements demand body redaction before local storage even at the cost of fidelity. Pair requests and responses within the same HTTP exchange, not by JSON-RPC ID alone, because clients can reuse IDs.
Status: accepted
