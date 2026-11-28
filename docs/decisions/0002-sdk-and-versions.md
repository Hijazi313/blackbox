# 0002: SDK and versions
Date: 2026-11-28
Question: Which SDK line and versions support the v1 fixture and workspace?
Options:
- TypeScript SDK v2: supports the modern revision; separate packages add setup.
- TypeScript SDK v1: familiar single package, but does not support the modern revision.
Choice: SDK v2, with exact versions recorded in the lockfile. Installed server 2.4.0, client 2.4.0, and Zod 4.6.7; Node adapter is not installed until needed. Tooling: TypeScript 5.9.3, Vitest 4.0.15, Biome 2.3.11, Node types 24.10.1, pnpm 9.15.0. Local Node is 24.18.1.
Why: v2 is stable and supports the modern fixture; exact pins and the lockfile make installs reproducible. The SDK is for the fixture and client checks, not rebuilding messages in the relay. Zod validates boundary data; hand-written validation would duplicate schema work. Vitest provides a local test runner; Node's built-in test runner is an alternative. TypeScript provides the required strict type checks.
Installed SDK inspection: `@modelcontextprotocol/core` 2.4.0 declares `LATEST_PROTOCOL_VERSION = "2025-11-25"` in `dist/internal.d.cts` and its bundled implementation. This is the latest handshake-era revision, not the latest overall MCP revision. Pinning it in the modern fixture would select legacy behavior and defeat the fixture's purpose; allow appropriate SDK negotiation or explicitly select `2026-07-28` where a modern-only fixture requires it. Do not treat this constant as an era detector.
Registry check: npm registry DNS failed at install time; pnpm completed installation and reported the versions above, but its output alone does not prove the latest registry tags. The npm web listings checked on 2026-11-28 showed server/client 2.4.0 and Zod 4.6.7 as latest. Check the registry again when available. Node and Express adapters were not installed.
What would change it: A supported SDK release or compatibility requirement that changes modern protocol support, or a verified dependency incompatibility.
Status: proposed
