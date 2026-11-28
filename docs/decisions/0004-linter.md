# 0004: Use Biome for linting
Date: 2026-11-28
Question: Which linter should check the workspace?
Options:
- Biome: one compact tool, with fewer ecosystem plugins.
- ESLint: flexible rules and plugins, with more configuration.
Choice: Biome.
Why: The skeleton needs basic checks, not a plugin ecosystem.
What would change it: A concrete rule or integration needed by Blackbox that Biome cannot provide.
Status: proposed

Test typechecking: use a separate root `tsconfig.test.json` and `pnpm typecheck` in CI instead of widening package builds. This checks test files without emitting them or changing each package's production output. Reconsider if package-specific test settings or builds require separate configurations.
