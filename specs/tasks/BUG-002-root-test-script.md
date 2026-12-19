# BUG-002 Root `npm test` has no test script
Status: Ready. Turned from the 2026-11-26 blocker row (`npm test`, repo root) in docs/bug-log.md, seen again 2026-12-04 (Probe nightly), by Atlas, Dec 10, 2026. Re-checked Dec 19, 2026: root package.json still has no "test" script.
Phase: 1
Tier: T3          Agent: Forge
Stories: all             Needs: T000 (merged), T003 to T006 (merged)
Branch: agent/BUG-002-root-test-script
Specs to read: 00 section 6 (checks)
Owns:
- `package.json` (repo root, `scripts` only)
Do not touch: anything else, especially package-lock.json dependencies, workspace package.json files, `.github/**`.
Problem: `npm test` at the repo root exits 1 with `Missing script: "test"`. Probe's nightly runs it first, so it reports a blocker even though `npm test --workspaces --if-present` passes (140 tests on Dec 4).
Steps:
1. Add `"test": "npm test --workspaces --if-present"` to the root `scripts`.
2. Do not add dependencies.
Done when:
- [ ] `npm ci` then `npm test` at the repo root exits 0 on Windows.
- [ ] The test count matches `npm test --workspaces --if-present`.
Questions: (none)
Handoff: (agent fills in: what changed, how to run checks, what is left)
