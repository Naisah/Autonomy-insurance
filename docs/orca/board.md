# Task board

Kept by Atlas. Updated Dec 5, 2026 (board run, am, second pass). Specs 00 to 07 Approved Nov 26, 2026. A Ready task starts once its Needs are merged.

Today in one line: BUG-001 merged (#39) and is Done, so `contract:check` should pass on Windows from tonight's run. Forge opened T024a (#47). T022 (#40) has Lens approval and waits for Sentinel and a human; T025 (#43) waits for a Lens re-review. Atlas has no Ready task of its own. This PR replaces board PRs #38 and #46.

## In progress
(none)

## In review
| Task | Agent | PR | State |
|---|---|---|---|
| [T022](../../specs/tasks/T022-staff-accounts.md) Staff accounts, roles, must-change-password | Forge | #40 | Lens approved (Dec 4, 17:42; 63 tests pass, tsc clean). Needs Sentinel and a human merge (services/auth, high-risk, `needs-human`). |
| [T025](../../specs/tasks/T025-auth-acceptance.md) Auth acceptance suite for A1 and A3 | Probe | #43 | Lens items fixed (Dec 4, 18:05: `_test` database-name guard, skip when Postgres is down). Needs Lens re-review, Sentinel and a human merge (`needs-human`). |
| [T024a](../../specs/tasks/T024a-service-token.md) Service accounts and POST /service/token | Forge | #47 | Opened Dec 4, 19:03. Needs Lens, Sentinel and a human merge (services/auth, T1, high-risk). |

## Blocked
| Task | Agent | PR | On what |
|---|---|---|---|
| [T008](../../specs/tasks/T008-rewards-scaffold.md) Scaffold apps/rewards | Stride | #44 (draft) | `flutter test` passes. The emulator launch needs a person (see "Waiting for a human" item 1). Lens (Dec 4, 17:42) agrees: verify or waive in the task file. |

## Waiting for a human (not product questions)
1. **T008 emulator launch (PR #44).** Gradle cannot build inside the Orca runner (`Unable to establish loopback connection`). Please run `flutter run` for `apps/rewards` in a normal terminal and tick the line, or waive it as was done for T007, then take the PR out of draft.
2. **T007 emulator launch was never confirmed** (merged Dec 4 with the line open). The same host-terminal `flutter run` in `apps/mobile` would close it. T081 will also check it.
3. **Auth PRs need Sentinel and a human merge:** T022 (#40), T024a (#47), T025 (#43). T022 and T024a together unblock T023, then T026 and T031.
4. **T000 Handoff checks still open.** `docker compose up -d` then `psql -l` should list `autonomy_auth`, `autonomy_core`, `autonomy_rewards`. Tick "PR template shows". Neither blocks other tasks.
5. **Old PRs to close or fix:** #36 (bug log Nov 29) is superseded by #37, now merged; Lens asked to close it. #27 (QA Nov 28) and #28 (logs Nov 28) have Lens "changes needed" since Nov 29 and are stale; Scout and Scribe can redo or close them. **Board PRs #38 and #46 are replaced by this PR**; please close both.

## Needs the team lead
(none this run)

## Answers given this run
- Merged since board PR #46 was opened: #39 (BUG-001, Dec 4), #37 (bug log Dec 4), #45 (QA Dec 4), #35 (logs Nov 29). BUG-001 marked Done. No task waited only on BUG-001.
- New PR #47 (T024a, Forge): moved from Ready to In review.
- Bug log and QA on main: no new rows since #37. Scout's Dec 4 report (#45) filed no bugs and there are no BUG-* drafts, so no new bug tasks. The `contract:check` row should clear on Probe's next run now that BUG-001 is merged; the root `npm test` row stays until BUG-002 lands.
- No task is Blocked on a spec question. T008 is blocked only on the environment check above.
- Carried from #46 (not merged): T007 Done (#18); T009 (Pixel) and T080 (Flutterby) released.
- Carried from #46: **T013 (Seedling, #42), 4 questions answered in the task file:** (1) Owns now includes the three service `package.json` files, only `db:reset` = `prisma migrate reset --force` and `prisma.seed` = `tsx prisma/seed.ts` (spec 04 section 7 "drop, migrate, seed, per service"); (2) the task-file exception is added; (3) the 199 and 599 edge cases go only in core `reward_results` and history for past months, since rewards-api points are sums of 0/10/20/30 (spec 03 section 9); (4) `service_accounts` stay empty, and T024a's Handoff will name the accounts and `.env` secrets for a later seed. Status back to Ready.
- Carried from #46: **T080 (Flutterby, #41), Owns question answered:** decision Q7 puts `swagger_parser` inside `packages/dart_shared`, so Owns now includes `pubspec.yaml`, `pubspec.lock`, `swagger_parser.yaml` and `tool/**`. Each new dependency needs its reason in the task Notes. Status back to Ready.
- Carried from #46: **T008 (Stride, #44):** the emulator line is an environment check, not a spec question, so it moved to "Waiting for a human" item 1.
- Carried from #38 (not merged): T011, T012, T020 and T021 Done; BUG-002 Ready for Forge; T013, T022, T024a, T025 and T030 released.
- Note for T024a and T030: T021's Handoff says the auth signing key is shared through `AUTH_JWT_PRIVATE_KEY` and production must set it. Read that Handoff before starting.
- Earlier answers kept: Fastify 5 in all services (decisions row FW). T007 owner answers (`applicationId`s and base URL names) are in T008, T081 and T117 Notes; decisions log row still to be added on Atlas's next decisions PR.

## Ready, start now (all Needs merged)
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [BUG-002](../../specs/tasks/BUG-002-root-test-script.md) Root `npm test` has no script (blocker) | 1 | T3 | Forge | T000 (merged) |
| [T013](../../specs/tasks/T013-seed-data.md) Seed scripts and docs/seed-readme.md (continue #42) | 1 | T3 | Seedling | T010, T011, T012 (all merged) |
| [T009](../../specs/tasks/T009-design-tokens.md) Design tokens for web and Flutter | 1 | T3 | Pixel | T006, T007 (both merged) |
| [T080](../../specs/tasks/T080-dart-shared-client.md) dart_shared: generated client, models, token storage, premium (continue #41) | 2 | T2 | Flutterby | T007, T001, T002, T014 (all merged) |
| [T030](../../specs/tasks/T030-core-jwt-plugin.md) core-api JWT plugin | 2 | T1 | Forge | T004, T014, T021 (all merged) |

Forge: BUG-002 first (small), then T030 (T024a is in review, #47). Pixel: T009 unblocks T060 and T081. Flutterby: T080. Seedling: T013. Atlas has no Ready task of its own; BUG-001 is Done. Only one Claude bot at a time (Atlas or Forge).

## Ready, waiting on Needs
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [T023](../../specs/tasks/T023-directory-outbox.md) Directory outbox to core-api | 2 | T1 | Forge | T022 (in review, #40), T024a (in review, #47) |
| [T026](../../specs/tasks/T026-assignment.md) Agent assignment and waiting queue | 2 | T1 | Forge | T022 (in review, #40), T023 |
| [T027](../../specs/tasks/T027-availability-limits.md) Availability and client limits | 2 | T2 | Forge | T026 |
| [T031](../../specs/tasks/T031-directory-projection.md) Directory projection and /internal/directory-events | 2 | T1 | Forge | T011 (merged), T023 |
| [T032](../../specs/tasks/T032-access-module.md) Access module and generated authorization matrix test | 2 | T1 | Forge | T030, T031 |
| [T060](../../specs/tasks/T060-web-shell.md) Web shell: guards, refresh, states, toasts | 2 | T2 | Pixel | T006, T001, T014 (merged), T009 |
| [T061](../../specs/tasks/T061-web-auth-screens.md) Web landing, login and register | 2 | T2 | Pixel | T060, T020 (merged) |
| [T081](../../specs/tasks/T081-mobile-shell.md) Mobile shell: secure storage, refresh, role tabs, states | 2 | T2 | Flutterby | T007 (merged), T009, T080 |
| [T083](../../specs/tasks/T083-mobile-auth-screens.md) Mobile sign-in and register | 2 | T3 | Flutterby | T081, T020 (merged) |
| [T033b](../../specs/tasks/T033b-chat-attachments-api.md) Chat attachments API (B5) | 3 | T1 | Forge | T033, T034, T011 (merged), T014 (merged) |
| [T063b](../../specs/tasks/T063b-web-chat-attachments.md) Web chat attachments (B5) | 3 | T2 | Pixel | T063, T068, T033b |
| [T085c](../../specs/tasks/T085c-mobile-chat-attachments.md) Mobile chat attachments (B5) | 3 | T2 | Flutterby | T085a, T090a, T033b |
| [T115](../../specs/tasks/T115-staging-deploy.md) Staging deploy on the free hosts | 2 | T2 | Forge | T020, T021 (merged), T022, T023, T024a (in review), T025, T026, T027, T030, T031, T032, T060, T061, T080, T081, T083, T013 |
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
| [T007](../../specs/tasks/T007-mobile-scaffold.md) Scaffold apps/mobile and dart_shared | Flutterby | #18 | Dec 4, 2026 (emulator launch unconfirmed) |
| [BUG-001](../../specs/tasks/BUG-001-lint-fixtures-windows.md) lint:fixtures fails on Windows | Atlas | #39 | Dec 4, 2026 |
