# Task board

Kept by Atlas. Updated Dec 10, 2026 (morning board run 6). Specs 00 to 07 Approved Nov 26, 2026. A Ready task starts once its Needs are merged.

Today in one line: T007, T011, T012, T020, T021, T022, T024a, T025, T030 and BUG-001 are merged and marked Done. T023, T009, T013 and T080 are Ready now, and BUG-002 is new. T008 (#44) is a draft and still blocked on the emulator launch. Atlas has no Ready task of its own.

## In progress
(none)

## In review
| Task | Agent | PR | State |
|---|---|---|---|
| [T008](../../specs/tasks/T008-rewards-scaffold.md) Scaffold apps/rewards | Stride | #44 | Draft. `flutter test` passes (3/3). "App launches on the emulator" is blocked: the runner fails Gradle with `Unable to establish loopback connection`. Needs a human to run it on the dev laptop. |

## Blocked
(none)

## Waiting for a human (not product questions)
1. **Check and merge PR #44 (T008).** Run `flutter build apk --debug` and launch on the emulator on the dev laptop, then mark the PR ready. It unblocks nothing else, but it is the last Phase 1 task.
2. **Close the old board PRs #38, #46, #48, #50, #52 and #53** (Dec 4 and Dec 5 board runs). This board replaces them.
3. **Open Probe, Scout and Scribe PRs** (#27, #28, #36) are not board work. Merge them when Lens approves.
4. **T000 Handoff checks still open.** `docker compose up -d` then `psql -l` should list `autonomy_auth`, `autonomy_core`, `autonomy_rewards` (needs Docker running). Tick "PR template shows" on the next new PR. Neither blocks other tasks.

## Needs the team lead
(none this run)

## Answers given this run
- Merged and marked Done: T007 (#18), T011 (#31), T012 (#33), T020 (#29), T021 (#34), T022 (#40), T024a (#47), T025 (#43), T030 (#49), BUG-001 (#39).
- Bug log: the root `npm test` blocker row (Missing script "test") is now Ready task [BUG-002](../../specs/tasks/BUG-002-root-test-script.md) for Forge (root `package.json` scripts only). The `contract:check` row is fixed by BUG-001 (#39); Probe's next nightly should clear it. The flutter rows clear when T008 merges. No Scout BUG-* drafts exist.
- T009, T013 and T080 (Owns widened Dec 5, #54): their Needs are all merged, so they are Ready. The earlier PRs #41, #42 and #51 were closed while blocked on Owns; start from current main, not from the old branches `agent/T009-design-tokens`, `agent/T013-seed-data`, `agent/T080-dart-shared-client`.
- T023: Needs T022 and T024a are merged, so it is Ready. T026, T031 and T060 wait on T023 or T009.
- Earlier decisions stay in docs/decisions.md.

## Ready, start now (all Needs merged)
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [T023](../../specs/tasks/T023-directory-outbox.md) Directory outbox to core-api | 2 | T1 | Forge | T022 (merged), T024a (merged) |
| [T009](../../specs/tasks/T009-design-tokens.md) Design tokens for web and Flutter | 1 | T3 | Pixel | T006 (merged), T007 (merged) |
| [T013](../../specs/tasks/T013-seed-data.md) Seed scripts and docs/seed-readme.md | 1 | T3 | Seedling | T010, T011, T012 (all merged) |
| [T080](../../specs/tasks/T080-dart-shared-client.md) dart_shared: generated client, models, token storage, premium | 2 | T2 | Flutterby | T007, T001, T002, T014 (all merged) |
| [BUG-002](../../specs/tasks/BUG-002-root-test-script.md) Root `npm test` has no test script (blocker) | 1 | T3 | Forge | T000 (merged) |

## Ready, waiting on Needs
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [T026](../../specs/tasks/T026-assignment.md) Agent assignment and waiting queue | 2 | T1 | Forge | T022 (merged), T023 |
| [T027](../../specs/tasks/T027-availability-limits.md) Availability and client limits | 2 | T2 | Forge | T026 |
| [T031](../../specs/tasks/T031-directory-projection.md) Directory projection and /internal/directory-events | 2 | T1 | Forge | T011 (merged), T023 |
| [T032](../../specs/tasks/T032-access-module.md) Access module and generated authorization matrix test | 2 | T1 | Forge | T030 (merged), T031 |
| [T060](../../specs/tasks/T060-web-shell.md) Web shell: guards, refresh, states, toasts | 2 | T2 | Pixel | T009 |
| [T061](../../specs/tasks/T061-web-auth-screens.md) Web landing, login and register | 2 | T2 | Pixel | T060, T020 (merged) |
| [T081](../../specs/tasks/T081-mobile-shell.md) Mobile shell: secure storage, refresh, role tabs, states | 2 | T2 | Flutterby | T009, T080 |
| [T083](../../specs/tasks/T083-mobile-auth-screens.md) Mobile sign-in and register | 2 | T3 | Flutterby | T081, T020 (merged) |
| [T033b](../../specs/tasks/T033b-chat-attachments-api.md) Chat attachments API (B5) | 3 | T1 | Forge | T033, T034, T011 (merged) |
| [T063b](../../specs/tasks/T063b-web-chat-attachments.md) Web chat attachments (B5) | 3 | T2 | Pixel | T063, T068, T033b |
| [T085c](../../specs/tasks/T085c-mobile-chat-attachments.md) Mobile chat attachments (B5) | 3 | T2 | Flutterby | T085a, T090a, T033b |
| [T115](../../specs/tasks/T115-staging-deploy.md) Staging deploy on the free hosts | 2 | T2 | Forge | T023, T026, T027, T031, T032, T060, T061, T080, T081, T083, T013 |
| [T116](../../specs/tasks/T116-demo-deploy.md) Demo deploy and local fallback | 8 | T2 | Forge | T115, T110, T111 |
| [T117](../../specs/tasks/T117-signed-apks.md) Signed release APKs for the demo | 8 | T2 | Flutterby | T116, T091, T100 |

## Done
| Task | Agent | PR | Merged |
|---|---|---|---|
| [T000](../../specs/tasks/T000-repo-hygiene.md) Repo hygiene | Forge | #8 | by Nov 28, 2026 |
| [T001](../../specs/tasks/T001-contract-tooling.md) Contract tooling | Atlas | #21 | by Nov 28, 2026 |
| [T002](../../specs/tasks/T002-premium-vectors.md) Premium formula test vectors and TS reference | Probe | #9 | Nov 26, 2026 |
| [T003](../../specs/tasks/T003-auth-scaffold.md) Scaffold services/auth | Forge | #14 | by Nov 28, 2026 |
| [T004](../../specs/tasks/T004-core-api-scaffold.md) Scaffold services/core-api | Forge | #15 | by Nov 28, 2026 |
| [T005](../../specs/tasks/T005-rewards-api-scaffold.md) Scaffold services/rewards-api | Forge | #17 | by Nov 28, 2026 |
| [T006](../../specs/tasks/T006-web-scaffold.md) Scaffold apps/web | Pixel | #16 | by Nov 28, 2026 |
| [T014](../../specs/tasks/T014-openapi-contract.md) OpenAPI contract v1.0.0 | Atlas | #22 | by Nov 28, 2026 |
| [T015](../../specs/tasks/T015-reward-vectors.md) Reward test vectors | Probe | #13 | by Nov 28, 2026 |
| [T010](../../specs/tasks/T010-auth-schema.md) Auth Prisma schema and first migration | Atlas | #25 | Nov 28, 2026 |
| [T007](../../specs/tasks/T007-mobile-scaffold.md) Scaffold apps/mobile and dart_shared | Flutterby | #18 | by Dec 10, 2026 |
| [T011](../../specs/tasks/T011-core-api-schema.md) core-api Prisma schema and first migration | Atlas | #31 | by Dec 10, 2026 |
| [T012](../../specs/tasks/T012-rewards-api-schema.md) rewards-api Prisma schema and first migration | Atlas | #33 | by Dec 10, 2026 |
| [T020](../../specs/tasks/T020-register-login.md) Register and login | Forge | #29 | by Dec 10, 2026 |
| [T021](../../specs/tasks/T021-session-jwks.md) Refresh rotation, logout, /auth/me, JWKS | Forge | #34 | by Dec 10, 2026 |
| [T022](../../specs/tasks/T022-staff-accounts.md) Staff accounts, roles, must-change-password | Forge | #40 | by Dec 10, 2026 |
| [T024a](../../specs/tasks/T024a-service-token.md) Service accounts and POST /service/token | Forge | #47 | by Dec 10, 2026 |
| [T025](../../specs/tasks/T025-auth-acceptance.md) Auth acceptance suite for A1 and A3 | Probe | #43 | by Dec 10, 2026 |
| [T030](../../specs/tasks/T030-core-jwt-plugin.md) core-api JWT plugin | Forge | #49 | by Dec 10, 2026 |
| [BUG-001](../../specs/tasks/BUG-001-lint-fixtures-windows.md) lint:fixtures fails on Windows | Atlas | #39 | by Dec 10, 2026 |
