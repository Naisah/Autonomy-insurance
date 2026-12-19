# Task board

Kept by Atlas. Updated Dec 19, 2026 (pm board run). Specs 00 to 07 Approved Nov 26, 2026. A Ready task starts once its Needs are merged.

Today in one line: Phase 2 services and web are merged (#56): T023, T026, T027, T031, T032, T060 and T061 are Done, plus T007, T011, T012, T020 to T022, T024a, T025, T030 and BUG-001 from earlier merges. Two big human-driven PRs wait for a human merge: #57 (mobile client, shell, sign-in, seed data) and #58 (Phase 3 chat, dashboard, agent desk). BUG-002 is the only task anyone can start now. Atlas has no Ready task of its own.

## In progress
(none)

## In review
| Task | Agent | PR | State |
|---|---|---|---|
| [T013](../../specs/tasks/T013-seed-data.md) Seed scripts and docs/seed-readme.md | Seedling (built by Claude) | #57 | High-risk (touches services). Needs Lens, Sentinel and a human merge. Mergeable. A person must run `npm run db:reset` once. |
| [T080](../../specs/tasks/T080-dart-shared-client.md) dart_shared generated client, token storage, premium | Flutterby (built by Claude) | #57 | Same PR. `flutter test` 29 passed in the PR run. |
| [T081](../../specs/tasks/T081-mobile-shell.md) Mobile shell | Flutterby (built by Claude) | #57 | Same PR. Not run on an emulator. |
| [T083](../../specs/tasks/T083-mobile-auth-screens.md) Mobile sign-in and register | Flutterby (built by Claude) | #57 | Same PR. Not run on an emulator. |
| [T009](../../specs/tasks/T009-design-tokens.md) Design tokens (Flutter sample test) | Pixel (built by Claude) | #57 | Web part merged in #56; the Flutter widget test is in #57. |
| T033 Chat REST, T034 Chat socket, T039 Dashboard API | Forge (built by Claude) | #58 | High-risk (chat access, Socket.IO auth). Needs Lens, Sentinel and a human merge. Task files arrive with the PR. |
| T062 Web client dashboard, T063 Web client chat, T068 Web agent desk | Pixel (built by Claude) | #58 | Same PR. New dependency `socket.io-client` (reason in T063). |
| [T008](../../specs/tasks/T008-rewards-scaffold.md) Scaffold apps/rewards | Stride | #44 | Draft. `flutter test` passes. "App launches on the emulator" needs a run on the dev laptop. |

## Blocked
(none)

## Waiting for a human (not product questions)
1. **Review and merge #57, then #58.** Both touch services/auth or core-api, so the Merge gate will not merge them. #57 unblocks T115 (staging deploy) and the mobile Phase 3 tasks T084, T085a, T090a (their task files are in #58). #58 unblocks T033b, T063b and, with #57, T085c.
2. **Board PRs never reach main.** Every board PR edits T1 task files, so the Merge gate labels it `needs-human` and the board on main fell three weeks behind. Please merge this PR, and close the old board PRs #38, #46, #48, #50, #52, #53 and #55: this board replaces them (BUG-002 from #55 is carried over here).
3. **Check and merge #44 (T008).** Run `flutter build apk --debug` and launch it on the emulator on the dev laptop, then mark the PR ready.
4. **Old bot PRs** #27 (QA Nov 28), #28 (logs Nov 28) and #36 (bugs Nov 29) are stale. Merge or close them.
5. **Bug log is stale.** The Nov 26 and Nov 28 rows in docs/bug-log.md are fixed on main (scaffolds merged, BUG-001 merged), except root `npm test` (BUG-002). Probe's next nightly should clear them; that file is Probe's, not Atlas's.
6. **T000 Handoff checks still open:** `docker compose up -d` then `psql -l` should list the three databases. Does not block anything.

## Needs the team lead
(none this run)

## Answers given this run
- Merged and marked Done: T007 (#18), T011 (#31), T012 (#33), T020 (#29), T021 (#34), T022 (#40), T024a (#47), T025 (#43), T030 (#49), BUG-001 (#39), and T023, T026, T027, T031, T032, T060, T061 (#56).
- T013, T080, T081 and T083 were listed in #56's description, but their commits landed after the merge and are not on main. They are In review in #57, not Done.
- BUG-002 (root `npm test`) was written in board PR #55, which never merged. Root package.json still has no `test` script, so the task is added here as Ready for Forge.
- No Blocked questions in any task file. No Scout BUG-* drafts and no new bug-log rows since Nov 29.
- Owns widenings in #56, #57 and #58 are noted in each task file; the reviewer confirms them. They change no user-visible behavior.
- Earlier decisions stay in docs/decisions.md.

## Ready, start now (all Needs merged)
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [BUG-002](../../specs/tasks/BUG-002-root-test-script.md) Root `npm test` has no test script (blocker) | 1 | T3 | Forge | T000, T003 to T006 (merged) |

## Ready, waiting on Needs
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [T033b](../../specs/tasks/T033b-chat-attachments-api.md) Chat attachments API (B5) | 3 | T1 | Forge | T033 (#58), T034 (#58), T011 (merged), T014 (merged) |
| [T063b](../../specs/tasks/T063b-web-chat-attachments.md) Web chat attachments (B5) | 3 | T2 | Pixel | T063 (#58), T068 (#58), T033b |
| [T085c](../../specs/tasks/T085c-mobile-chat-attachments.md) Mobile chat attachments (B5) | 3 | T2 | Flutterby | T085a, T090a, T033b |
| T084, T085a, T090a mobile client dashboard, client chat, agent home | 3 | T2 | Flutterby | Task files arrive with #58; they need #57 (mobile shell) and #58 |
| [T115](../../specs/tasks/T115-staging-deploy.md) Staging deploy on the free hosts | 2 | T2 | Forge | T080, T081, T083, T013 (all #57); the rest merged |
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
| [T020](../../specs/tasks/T020-register-login.md) Register and login | Forge | #29 | Nov 29, 2026 |
| [T007](../../specs/tasks/T007-mobile-scaffold.md) Scaffold apps/mobile and dart_shared | Flutterby | #18 | Dec 4, 2026 |
| [T011](../../specs/tasks/T011-core-api-schema.md) core-api Prisma schema and first migration | Atlas | #31 | Dec 4, 2026 |
| [T012](../../specs/tasks/T012-rewards-api-schema.md) rewards-api Prisma schema and first migration | Atlas | #33 | Dec 4, 2026 |
| [T021](../../specs/tasks/T021-session-jwks.md) Refresh rotation, logout, /auth/me, JWKS | Forge | #34 | Dec 4, 2026 |
| [BUG-001](../../specs/tasks/BUG-001-lint-fixtures-windows.md) lint:fixtures on Windows | Atlas | #39 | Dec 4, 2026 |
| [T022](../../specs/tasks/T022-staff-accounts.md) Staff accounts, roles, must-change-password | Forge | #40 | Dec 5, 2026 |
| [T025](../../specs/tasks/T025-auth-acceptance.md) Auth acceptance suite for A1 and A3 | Probe | #43 | Dec 5, 2026 |
| [T024a](../../specs/tasks/T024a-service-token.md) Service accounts and POST /service/token | Forge | #47 | Dec 10, 2026 |
| [T030](../../specs/tasks/T030-core-jwt-plugin.md) core-api JWT plugin | Forge | #49 | Dec 10, 2026 |
| [T023](../../specs/tasks/T023-directory-outbox.md) Directory outbox to core-api | Forge (built by Claude) | #56 | Dec 17, 2026 |
| [T026](../../specs/tasks/T026-assignment.md) Agent assignment and waiting queue | Forge (built by Claude) | #56 | Dec 17, 2026 |
| [T027](../../specs/tasks/T027-availability-limits.md) Availability and client limits | Forge (built by Claude) | #56 | Dec 17, 2026 |
| [T031](../../specs/tasks/T031-directory-projection.md) Directory projection | Forge (built by Claude) | #56 | Dec 17, 2026 |
| [T032](../../specs/tasks/T032-access-module.md) Access module and authorization matrix test | Forge (built by Claude) | #56 | Dec 17, 2026 |
| [T060](../../specs/tasks/T060-web-shell.md) Web shell | Pixel (built by Claude) | #56 | Dec 17, 2026 |
| [T061](../../specs/tasks/T061-web-auth-screens.md) Web landing, login and register | Pixel (built by Claude) | #56 | Dec 17, 2026 |
