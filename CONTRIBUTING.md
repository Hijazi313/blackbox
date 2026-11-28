# Contributing to Blackbox

Blackbox is developed in small, reviewable milestones. Read [SPEC.md](SPEC.md) for release scope and [the setup plan](docs/SETUP-PLAN.md) for the current milestone and checkpoint. Agents must also follow [AGENTS.md](AGENTS.md), including its brief, build, verify, debrief, and human-confirmation loop. Do not begin the next milestone until it is confirmed.

## Set up

Follow the [README](README.md) to install the pinned Node and pnpm versions. Run `nvm use` from the repository root when starting a new shell. Install from the lockfile with `pnpm install --frozen-lockfile`; commit the lockfile when dependency changes update it.

## Branches and starting work

- Treat `main` as the integration branch. Start each independent change from an up-to-date `origin/main` on a short-lived topic branch. Agent-created branches use `codex/<short-description>` unless instructed otherwise; other contributors can use names such as `feat/<description>` or `fix/<description>`.
- Before branching, inspect `git status --short --branch` and preserve any staged, unstaged, or untracked work. Fetch the remote, then create the branch from the intended base, for example `git switch --no-track -c codex/add-redaction origin/main`. Do not silently discard changes or move another person's branch.
- Use a separate worktree when work would interfere; coordinate ownership and preserve work before removing it. Worktrees share the repository and do not isolate ports, credentials, or services.
- Keep branches focused; at handoff state the milestone, branch, checkout, base, owner, outstanding work, and verification status.

## Build and verify

- Follow the current milestone and existing code conventions. Keep `packages/core` free of network and file I/O, validate incoming data with Zod, forward messages faithfully, and bind servers to `127.0.0.1` unless directed otherwise. Redact sensitive headers before storage; request and response bodies stay raw in the local store (needed for replay; see [decision 0003](docs/decisions/0003-event-record.md)). Body redaction applies to exports and Blackbox's own diagnostic logs.
- Add tests for behavior and relevant edge cases. Use fixtures rather than live services or AI models. Tests must not pass with zero tests; do not enable `passWithNoTests`. The [fake server README](fixtures/fake-server/README.md) describes its behavior and limits; its tests require a temporary localhost port.
- Justify each new dependency and consider an alternative. Do not bypass pnpm's release-age policy; any new install-script allowance needs a decision note. Record decisions that could reasonably go another way in [docs/decisions](docs/decisions/) using the [template](docs/decisions/0000-template.md). Keep explanations of purpose and limitations close to the code they describe.
- Before proposing a change, run the same checks as CI from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm test
```

`pnpm build` includes TypeScript typechecking for the current workspace packages' source files; each package's build runs `tsc`, but its configuration excludes test files. Vitest runs the tests without a separate TypeScript typecheck. Report actual results, failures, and checks not run, and label anything unverified as unverified. Fix failures or explain a blocker; do not present unrun checks as passed. CI success does not replace the milestone's human confirmation.

## Commits and publishing

- Review the diff and stage specific relevant files, preserving unrelated changes. Commit each coherent, reviewable increment with its tests and documentation; do not split a single change mechanically by file or layer.
- Use Conventional Commit subjects such as `feat(core): add header redaction` or `test(fixture): reject legacy initialization`. Explain what changed and why; put non-obvious rationale, compatibility impacts, and migrations in the body where needed.
- Publishing and merging require authorization. Before an authorized push, review the commits and verification evidence. Push the topic branch with `git push -u origin <branch>` on its first publication; subsequent pushes use its configured upstream. Confirm the remote branch points to the intended commit.
- Never force-push `main` or rewrite shared history. Prefer a new commit or revert. If an unmerged personal branch must be rewritten, coordinate with anyone using it and use `--force-with-lease`, not an unconditional force push.

## Pull requests and integration

- Submit a focused pull request (PR) from the topic branch to `main`. Describe the problem, resulting behavior, relevant decisions, verification results, and remaining limitations. Use a concise title consistent with the commit convention.
- Review the complete diff and check GitHub Actions for the **current PR head** after the last push. Resolve review comments and rerun checks after changes. Require a human reviewer when one is available; obtain milestone confirmation separately as required by [AGENTS.md](AGENTS.md).
- Merge only when the requested review, applicable checks, and authorization are satisfied. Prefer squash merging a focused PR so `main` receives one coherent commit; preserve useful context in the final message. Delete a merged topic branch when safe, after checking no remaining work depends on it.
- Repository administrators should configure `main` protection to require PRs and the CI check and block force pushes and deletion; require independent approval when a reviewer is available. This document states the intended policy, not proof that GitHub enforces it. Until configured, contributors must follow the workflow manually.

## Repository hygiene

Do not commit credentials, real session data, dependencies, generated build output, or logs. Keep fixtures and captured traffic sanitized. The repository-root `recordings/` directory is gitignored because recordings can contain raw bodies. The recorder is not implemented and `--out` can name another directory, which this rule does not protect. Review staged content: `.gitignore` does not untrack files or detect secrets. If a secret is committed, revoke or rotate it; deleting it in a later commit is insufficient.
