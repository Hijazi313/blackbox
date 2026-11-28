# 0007: Pin pnpm 11.29.0
Date: 2026-11-28
Question: Which pnpm version should the workspace and CI use?
Options:
- Pin pnpm 11.29.0: supported and tested with this workspace; requires planned updates.
- Keep 9.15.0: avoids migration work, but no longer receives upstream security support.
- Use pnpm 12: the Rust rewrite is stable, but adds a separate migration to this checkpoint.
Choice: Pin pnpm 11.29.0 in `packageManager`; CI reads that pin.
Why: The upstream [security policy](https://github.com/pnpm/pnpm/blob/main/SECURITY.md) lists 9 and earlier as unsupported and 11 as supported through 2027-04-30. The npm registry listed 11.29.0 as the newest 11.x on 2026-11-28. The [installation documentation](https://pnpm.io/installation) supports Node 26 with pnpm 11. We considered and deferred the [pnpm 12 Rust rewrite](https://pnpm.io/blog/releases/12.0); the current installation page says 12 is stable and the `latest` tag points to 12, rather than requiring the earlier `next-12` tag.
What would change it: A security issue, loss of 11.x support, a dependency incompatibility, or a tested reason to adopt pnpm 12.
Migration: pnpm 11's default release-age policy rejected existing newly published Rollup entries, so the lockfile was regenerated under that policy. Its strict build policy also required an explicit `esbuild` install-script allowance; leaving scripts unapproved fails the frozen install, while disabling the policy globally would be broader.
Status: accepted
