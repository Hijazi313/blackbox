# 0005: Pin the development and CI Node version
Date: 2026-11-28
Question: How should the workspace select a Node runtime?
Options:
- Pin an exact release: reproducible local and CI environments, but updates require a deliberate edit.
- Track an LTS major automatically: security updates arrive sooner, but installations can differ between developers and CI.
Choice: Pin Node 26.13.1 in `.nvmrc`, use it in CI, and match `engines.node`.
Why: It is the latest stable LTS release in the Node release index checked on 2026-11-28. One file controls both nvm and CI. Update the pin deliberately as security releases appear.
What would change it: A supported dependency incompatibility or a requirement to test multiple Node releases.
Status: proposed
