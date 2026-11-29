# Contributing to Blackbox

Blackbox is developed in small, reviewable milestones. Read [SPEC.md](SPEC.md) for release scope and [the setup plan](docs/SETUP-PLAN.md) for the current milestone and checkpoint. Agents must also follow [AGENTS.md](AGENTS.md), including its brief, build, verify, debrief, and human-confirmation loop. Do not begin the next milestone until it is confirmed.

## Set up

Follow the [README](README.md) to install the pinned Node and pnpm versions. Run `nvm use` from the repository root when starting a new shell. Install from the lockfile with `pnpm install --frozen-lockfile`; commit the lockfile when dependency changes update it.

## Starting a milestone

Work directly on `main`. Inspect Git status and preserve existing work before changing anything. Complete one milestone at a time, including its tests and documentation. Do not create topic branches or pull requests.

## Build and verify

- Follow the current milestone and existing code conventions. Keep `packages/core` free of network and file I/O, validate incoming data with Zod, forward messages faithfully, and bind servers to `127.0.0.1` unless directed otherwise. Redact sensitive headers before storage; request and response bodies stay raw in the local store (needed for replay; see [decision 0003](docs/decisions/0003-event-record.md)). Body redaction applies to exports and Blackbox's own diagnostic logs.
- Add tests when they meaningfully verify behavior or relevant edge cases. Use fixtures rather than live services or AI models. Tests must not pass with zero tests; do not enable `passWithNoTests`. The [fake server README](fixtures/fake-server/README.md) describes its behavior and limits; its tests require a temporary localhost port.
- Justify each new dependency and consider an alternative. Do not bypass pnpm's release-age policy; any new install-script allowance needs a decision note. Record decisions that could reasonably go another way in [docs/decisions](docs/decisions/) using the [template](docs/decisions/0000-template.md). Keep explanations of purpose and limitations close to the code they describe.
- Choose checks appropriate to the change and run any required checks. For example, CI runs the following from the repository root:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```

`pnpm test` builds first so tests that import built packages cannot silently use stale output. `pnpm build` typechecks the current workspace packages' source files. `pnpm typecheck` separately typechecks test files without emitting output. Report actual results, failures, and checks not run, and label anything unverified as unverified. Fix failures or explain a blocker; do not present unrun checks as passed. CI success does not replace the milestone's human confirmation.

## Commits and publishing

- Run appropriate and required checks and show their actual results. Review and stage the completed milestone changes, including code, tests, and documentation, then stop for human review. Do not commit until the human approves the staged changes.
- After approval, make one coherent local commit per milestone. Use a Conventional Commit subject, such as `feat(recorder): record events in JSONL`. Do not push until the human explicitly instructs you to push.
- After an authorized push, verify GitHub Actions for that exact commit and report the result. Never force-push `main` or rewrite shared history; prefer a new commit or revert.
- GitHub branch protection is an administrative configuration, not proof of the workflow above. Configure it consistently with direct commits if desired.

## Repository hygiene

Do not commit credentials, real session data, dependencies, generated build output, or logs. Keep fixtures and captured traffic sanitized. The repository-root `recordings/` directory is gitignored because recordings can contain raw bodies. The recorder is not implemented and `--out` can name another directory, which this rule does not protect. Review staged content: `.gitignore` does not untrack files or detect secrets. If a secret is committed, revoke or rotate it; deleting it in a later commit is insufficient.
