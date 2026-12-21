# BUG-002 Root `npm test` has no script
Status: In review
Phase: 1
Tier: T3          Agent: Forge
Stories: all             Needs: T000 (merged)
Branch: agent/BUG-002-root-test-script
Specs to read: docs/orca-bots.md section 5 (Nightly tests runs `npm test` at the repo root); T000 task file
Owns:
- root `package.json` (the `scripts` block only)
Do not touch: anything else, especially `package-lock.json` dependencies, workspace `package.json` files, apps/**, services/**, packages/**, `.github/**`.
Problem: the Nightly tests automation runs `npm test` at the repo root. The root `package.json` (T000) has no `test` script, so it exits 1 with `npm error Missing script: "test"`. The suites themselves pass per workspace (`npm test --workspaces --if-present`: 140 tests on 2026-12-04).
Steps:
1. Add a root script `"test": "npm test --workspaces --if-present"` next to the existing forwarding scripts.
2. Do not add dependencies or change any other script.
Done when:
- `npm test` at the repo root runs every npm workspace's tests and exits 0 on current main.
- A failing test in any one workspace makes root `npm test` exit non-zero (check by breaking one test locally, then revert).
- `npm ci` still passes with no lockfile change.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: root `package.json` scripts only, added `"test": "npm test --workspaces --if-present"`. No dependency or lockfile change (`npm ci` clean, git shows only package.json and this file).
- Check: `npm test` at root now runs every workspace. On this Windows machine without Postgres it ran all suites and exited 1 because three auth and core-api suites need Postgres (assignment, availability, auth-acceptance); that also shows a failing workspace makes root exit non-zero. All other suites passed (contracts 110, rewards-api, web, others). Not verified here: exit 0 with Postgres up (`docker compose up -d postgres`); please confirm in CI/nightly.
- Left: nothing.
