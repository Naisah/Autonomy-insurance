# Task board

Kept by Atlas. Updated Dec 4, 2026 (board run, pm). Specs 00 to 07 Approved Nov 26, 2026. A Ready task starts once its Needs are merged.

Today in one line: T011, T012 and T021 merged today (T020 on Nov 29); all four are Done. T013, T022, T024a, T025 and T030 can start now. Probe's root `npm test` blocker became BUG-002 (Forge). Atlas takes BUG-001. T007 (#18) is still a draft and needs a human.

## In progress
(none)

## In review
| Task | Agent | PR | State |
|---|---|---|---|
| [T007](../../specs/tasks/T007-mobile-scaffold.md) Scaffold apps/mobile and dart_shared | Flutterby | #18 | Draft, `needs-human`. "App launches on the emulator" not met yet (Android licenses not accepted). |

## Blocked
(none)

## Waiting for a human (not product questions)
1. **Finish and merge PR #18 (T007).** Still a draft. It unblocks T008, T009, T080 and T081, and through T009 the web shell T060.
2. **T000 Handoff checks still open.** `docker compose up -d` then `psql -l` should list `autonomy_auth`, `autonomy_core`, `autonomy_rewards` (needs Docker running). Tick "PR template shows". Neither blocks other tasks.
3. **Android SDK licenses** on the laptop that runs Flutterby and Stride (`flutter doctor --android-licenses`). Until then T007 and T008 cannot meet "app launches on the emulator".
4. **Old docs PRs are piling up without a Lens review:** #27 (QA Nov 28), #28 and #35 (logs Nov 28 and 29), #36 and #37 (bug log Nov 29 and Dec 4). #36 and #37 edit the same rows of `docs/bug-log.md`; #37 is newer and repeats #36's findings, so #36 can likely be closed. Please run Lens on the rest or close them.

## Needs the team lead
(none this run)

## Answers given this run
- Merged since the last board: #29 (T020), #31 (T011), #33 (T012), #34 (T021). Task files marked Done.
- Released (all Needs now merged): T013 Seedling (T010, T011, T012), T022 Forge (T021), T024a Forge (T021), T025 Probe (T021), T030 Forge (T004, T014, T021).
- Bug log (main, plus unmerged #37): the root `npm test` blocker row (no `test` script in root `package.json`, seen again Dec 4) is now Ready task [BUG-002](../../specs/tasks/BUG-002-root-test-script.md) for Forge (T000 lane, root `package.json`). The `contract:check` blocker is BUG-001 (Atlas). The two `flutter test` rows wait on T007 and T008; #37 reports Flutter is now on the runner's PATH, so the PATH item was removed from "Waiting for a human". No BUG-* drafts from Scout exist; no Scout QA run has filed bugs yet.
- No task is Blocked and no task file has open Questions.
- Note for T024a and T030: T021's Handoff says the auth signing key is shared through `AUTH_JWT_PRIVATE_KEY` and production must set it; a later task may move key handling into one shared file. Read that Handoff before starting.
- Earlier answers kept: Fastify 5 in all services (decisions row FW). T007 owner answers (`applicationId`s and base URL names) are in T008, T081 and T117 Notes; decisions log row still to be added on Atlas's next decisions PR.

## Ready, start now (all Needs merged)
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [BUG-001](../../specs/tasks/BUG-001-lint-fixtures-windows.md) lint:fixtures fails on Windows (blocker) | 1 | T2 | Atlas | T001 (merged) |
| [BUG-002](../../specs/tasks/BUG-002-root-test-script.md) Root `npm test` has no script (blocker) | 1 | T3 | Forge | T000 (merged) |
| [T013](../../specs/tasks/T013-seed-data.md) Seed scripts and docs/seed-readme.md | 1 | T3 | Seedling | T010, T011, T012 (all merged) |
| [T022](../../specs/tasks/T022-staff-accounts.md) Staff accounts, roles, must-change-password | 2 | T2 | Forge | T021 (merged) |
| [T024a](../../specs/tasks/T024a-service-token.md) Service accounts and POST /service/token | 2 | T1 | Forge | T021 (merged) |
| [T025](../../specs/tasks/T025-auth-acceptance.md) Auth acceptance suite for A1 and A3 | 2 | T2 | Probe | T021 (merged) |
| [T030](../../specs/tasks/T030-core-jwt-plugin.md) core-api JWT plugin | 2 | T1 | Forge | T004, T014, T021 (all merged) |

Atlas takes BUG-001 now. Forge: BUG-002 first (small), then T024a and T022 (they unblock T023, T026, T031), then T030. Only one Claude bot at a time (Atlas or Forge).

## Ready, waiting on Needs
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [T008](../../specs/tasks/T008-rewards-scaffold.md) Scaffold apps/rewards | 1 | T3 | Stride | T007 |
| [T009](../../specs/tasks/T009-design-tokens.md) Design tokens for web and Flutter | 1 | T3 | Pixel | T006 (merged), T007 |
| [T023](../../specs/tasks/T023-directory-outbox.md) Directory outbox to core-api | 2 | T1 | Forge | T022, T024a |
| [T026](../../specs/tasks/T026-assignment.md) Agent assignment and waiting queue | 2 | T1 | Forge | T022, T023 |
| [T027](../../specs/tasks/T027-availability-limits.md) Availability and client limits | 2 | T2 | Forge | T026 |
| [T031](../../specs/tasks/T031-directory-projection.md) Directory projection and /internal/directory-events | 2 | T1 | Forge | T011 (merged), T023 |
| [T032](../../specs/tasks/T032-access-module.md) Access module and generated authorization matrix test | 2 | T1 | Forge | T030, T031 |
| [T060](../../specs/tasks/T060-web-shell.md) Web shell: guards, refresh, states, toasts | 2 | T2 | Pixel | T006 (merged), T009, T001 (merged), T014 (merged) |
| [T061](../../specs/tasks/T061-web-auth-screens.md) Web landing, login and register | 2 | T2 | Pixel | T060, T020 (merged) |
| [T080](../../specs/tasks/T080-dart-shared-client.md) dart_shared: generated client, models, token storage, premium | 2 | T2 | Flutterby | T007, T001 (merged), T002 (merged), T014 (merged) |
| [T081](../../specs/tasks/T081-mobile-shell.md) Mobile shell: secure storage, refresh, role tabs, states | 2 | T2 | Flutterby | T007, T009, T080 |
| [T083](../../specs/tasks/T083-mobile-auth-screens.md) Mobile sign-in and register | 2 | T3 | Flutterby | T081, T020 (merged) |
| [T033b](../../specs/tasks/T033b-chat-attachments-api.md) Chat attachments API (B5) | 3 | T1 | Forge | T033, T034, T011 (merged), T014 (merged) |
| [T063b](../../specs/tasks/T063b-web-chat-attachments.md) Web chat attachments (B5) | 3 | T2 | Pixel | T063, T068, T033b |
| [T085c](../../specs/tasks/T085c-mobile-chat-attachments.md) Mobile chat attachments (B5) | 3 | T2 | Flutterby | T085a, T090a, T033b |
| [T115](../../specs/tasks/T115-staging-deploy.md) Staging deploy on the free hosts | 2 | T2 | Forge | T020 (merged), T021 (merged), T022, T023, T024a, T025, T026, T027, T030, T031, T032, T060, T061, T080, T081, T083, T013 |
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
| [T011](../../specs/tasks/T011-core-api-schema.md) core-api Prisma schema and first migration | Atlas | #31 | Dec 4, 2026 |
| [T012](../../specs/tasks/T012-rewards-api-schema.md) rewards-api Prisma schema and first migration | Atlas | #33 | Dec 4, 2026 |
| [T021](../../specs/tasks/T021-session-jwks.md) Refresh rotation, logout, /auth/me, JWKS | Forge | #34 | Dec 4, 2026 |
