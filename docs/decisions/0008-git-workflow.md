# 0008: Review changes on topic branches
Date: 2026-11-28
Question: How should changes reach the main integration branch?
Options:
- Short-lived topic branches and pull requests: provides a reviewable diff and CI on the proposed change, at the cost of an extra review and integration step.
- Direct commits to main: simpler for solo work, but changes reach the shared branch before pull-request review.
Choice: Use topic branches and pull requests; prefer squash merging focused changes.
Why: A clear review and verification boundary supports reliable collaboration. GitHub branch protection is an intended administrative follow-up, not an assertion that it is already configured. Explicit user instructions can authorize exceptions.
What would change it: A documented team need that makes another workflow safer or more practical.
Status: superseded by the current workflow in [AGENTS.md](../../AGENTS.md) and [CONTRIBUTING.md](../../CONTRIBUTING.md).
