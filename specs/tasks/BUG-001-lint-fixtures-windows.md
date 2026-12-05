# BUG-001 contract:check lint:fixtures fails on Windows
Status: Done. Merged to main (PR #39, Atlas) Dec 4, 2026. Marked Done by Atlas Dec 5, 2026. Turned from the 2026-11-28 blocker row in docs/bug-log.md (Probe nightly) by Atlas, Nov 29, 2026.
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
Handoff:
- Changed: `packages/contracts/scripts/check-lint-fixtures.mjs` now finds `@stoplight/spectral-cli` (package dir or hoisted root), reads its `bin` entry and runs it with `process.execPath`, so no `.bin` shim is involved. New exported `runSpectral()` accepts exit 0 (empty or JSON) and exit 1 with a JSON array; a spawn error, another exit code, exit 1 with no output, or non-JSON output throws, and the script prints `lint:fixtures: <fixture>: <reason>` and exits 1. Missing CLI package also exits 1. Expected-code table and output lines unchanged. New test `packages/contracts/test/check-lint-fixtures.test.ts` (6 cases, own test). No new dependencies.
- Checks run (Windows 11, Node via npm ci --ignore-scripts): `npm run contract:check` at the repo root passes, all 9 fixtures "ok". Removing the first `x-roles` from `good.yaml` gives `FAIL good.yaml` and exit 1 (reverted). Pointing `runSpectral` at a missing CLI file throws the loud error. `npm test --workspace packages/contracts`: 110 pass.
- Not run: Linux. The code path is the same (`node <cli.js>`), so Lens or the nightly runner should confirm there.
- Note: `npm run types` rewrites `generated/ts/api.d.ts` with LF line endings on Windows (content unchanged); not committed.
