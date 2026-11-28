# 0007: Pin pnpm 9.15.0
Date: 2026-11-28
Question: Why use and pin pnpm 9.15.0 for the workspace?
Options:
- Keep pnpm 9.15.0: the version already available when M1 was built and used to produce the lockfile; it is older and needs deliberate updates.
- Upgrade pnpm now: gain newer fixes and features, but require a fresh compatibility and lockfile review without a current project need.
Choice: Keep pnpm 9.15.0 pinned in `packageManager`.
Why: This was the available version when the workspace was created, and the workspace install and checks passed with it. The exact version makes local and CI setup repeatable. This is not a claim that 9.15.0 is the latest or uniquely optimal version.
What would change it: A security issue, dependency requirement, or useful improvement that justifies testing an upgrade and updating the lockfile if needed.
Status: accepted
