# 0006: Modern-only fake MCP server
Date: 2026-11-28
Question: How should the v1 fixture serve a modern MCP tool over HTTP?
Options:
- SDK v2 handler and Node adapter: exercises the real SDK, with an adapter dependency.
- Hand-written HTTP and JSON-RPC: fewer dependencies, but risks implementing the wire protocol incorrectly.
Choice: SDK handler with `2026-07-28` explicitly supported and legacy traffic rejected.
Why: It gives the relay a realistic, local target and makes the fixture's era unambiguous. JSON response mode keeps this first example readable; the SDK warns it drops mid-call notifications, which the greet fixture does not emit. Streaming remains a proxy requirement to test separately.
What would change it: A fixture requirement that needs streaming or protocol behavior this handler cannot represent.
Status: proposed
