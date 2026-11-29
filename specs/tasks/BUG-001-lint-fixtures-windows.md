# BUG-001 contract:check lint:fixtures fails on Windows
Status: Ready. Turned from the 2026-11-28 blocker row in docs/bug-log.md (Probe nightly) by Atlas, Nov 29, 2026.
Phase: 1
Tier: T2          Agent: Atlas
Stories: all             Needs: T001 (merged)
Branch: agent/BUG-001-lint-fixtures-windows
Specs to read: 05 section 6; packages/contracts/README.md
Owns:
- `packages/contracts/scripts/check-lint-fixtures.mjs`
Do not touch: anything else, especially `packages/contracts/openapi.yaml`, `.spectral.yaml` and the fixtures.
Problem: `npm run contract:check` fails in `lint:fixtures` on Windows. The script runs the extensionless POSIX shim `node_modules/.bin/spectral` with `execFileSync` and no shell. On Windows the shim does not run, `e.stdout` is empty and every fixture is scored as `got []`. The rules themselves work.
Steps:
1. Run the Spectral CLI through Node instead of the `.bin` shim (resolve the `@stoplight/spectral-cli` bin entry and call `process.execPath` with it), so it behaves the same on Windows and Linux.
2. If Spectral prints nothing or exits with a spawn error (not a lint exit code 1), fail loudly with the error instead of scoring `got []`.
3. Keep the expected-code table and the output format unchanged.
Done when:
- `npm run contract:check` at the repo root passes on Windows and on Linux (all 9 fixtures "ok").
- Breaking a fixture on purpose (for example removing `x-roles` from `good.yaml`) still makes the script exit 1.
- A spawn failure prints an error and exits 1.
Questions: (none)
Handoff: (agent fills in)
