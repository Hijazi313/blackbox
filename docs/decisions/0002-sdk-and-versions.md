# 0002: SDK and versions
Date: 2026-11-28
Question: Which SDK line and versions support the v1 fixture and workspace?
Options:
- TypeScript SDK v2: supports the modern revision; separate packages add setup.
- TypeScript SDK v1: familiar single package, but does not support the modern revision.
Choice: SDK v2, with exact versions recorded in the lockfile. The resolved versions are listed below; the Node adapter is installed for the fixture. The workspace pins Node 26.13.1 and pnpm 11.29.0.
Why: v2 is stable and supports the modern fixture; exact pins and the lockfile make installs reproducible. The SDK is for the fixture and client checks, not rebuilding messages in the relay. Zod validates boundary data; hand-written validation would duplicate schema work. Vitest provides a local test runner; Node's built-in test runner is an alternative. TypeScript provides the required strict type checks.
Installed SDK inspection: `@modelcontextprotocol/core` 2.4.0 declares `LATEST_PROTOCOL_VERSION = "2025-11-25"` in `dist/internal.d.cts` and its bundled implementation. This is the latest handshake-era revision, not the latest overall MCP revision. Pinning it in the modern fixture would select legacy behavior and defeat the fixture's purpose; allow appropriate SDK negotiation or explicitly select `2026-07-28` where a modern-only fixture requires it. Do not treat this constant as an era detector.
Registry check: npm registry DNS failed at install time; pnpm completed installation and reported the versions above, but its output alone does not prove the latest registry tags. The npm web listings checked on 2026-11-28 showed server/client 2.4.0 and Zod 4.6.7 as latest. Check the registry again when available. The Express adapter is not installed.
What would change it: A supported SDK release or compatibility requirement that changes modern protocol support, or a verified dependency incompatibility.
Status: proposed

Lockfile resolution checked 2026-11-28: server 2.4.0, client 2.4.0, core 2.4.0, Node adapter 2.1.2, Zod 4.6.7, TypeScript 7.0.2, Vitest 5.1.2, Biome 2.6.9 and Node types 26.6.11. The fixture directly depends on server, Node adapter and Zod. The Node adapter connects the SDK's HTTP handler to Node; manually adapting web requests is the alternative but adds transport code to the fixture. Node is now pinned to 26.13.1 in `.nvmrc` and `engines.node`, and pnpm to 11.29.0 in `packageManager`.

Tooling registry check on 2026-11-28: the previous TypeScript 5.9.3, Vitest 4.0.15, and Biome 2.3.11 pins were stale rather than deliberate compatibility holds; npm listed 7.0.2, 5.1.2, and 2.6.9 respectively as latest, so we updated them. Node types 24.10.1 lagged the Node 26 runtime, so we aligned the major to 26.6.11. Exact pins keep future changes deliberate.

TypeScript 7.0 ships no programmatic compiler API; its team expects a new API in 7.1, and recommends the `@typescript/typescript6` npm alias as a compatibility fallback ([announcement](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/), checked 2026-11-28).
