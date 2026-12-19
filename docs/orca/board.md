# Task board

Kept by Atlas. Updated Dec 20, 2026 (board run, Dec 19 pm slot). Specs 00 to 07 Approved Nov 26, 2026. A Ready task starts once its Needs are merged.

Today in one line: Phases 2, 3 and 4 are all merged (#56, #57, #58, #60, #62). T033b and T115 (Forge) are now Ready. Scout's three major web bugs are Ready as BUG-003 to BUG-005 (Pixel). BUG-002 (Forge) is still open. Phases 5 to 7 have no task files yet.

## In progress
(none)

## In review
| Task | Agent | PR | State |
|---|---|---|---|
| [T008](../../specs/tasks/T008-rewards-scaffold.md) Scaffold apps/rewards | Stride | #44 | Open since Dec 4. `flutter test` passes; "app launches on the emulator" not yet checked on the dev laptop. |

## Blocked
(none)

## Waiting for a human (not product questions)
1. **Merge this board PR and close the older board PRs** #38, #46, #48, #50, #52, #53, #55 and #59. This PR replaces all of them. Board PRs edit T1 task files, so the Merge gate labels them `needs-human`. That is why the board on main has been out of date since Nov 29.
2. **Finish PR #44 (T008).** Run the Rewards app once on the emulator, then review and merge. Stride's Rewards app tasks (Phase 6) wait on it.
3. **Close the stale log PRs** #27 (qa-2026-11-28), #28 (logs-2026-11-28) and #36 (bugs-2026-11-29), or rebase them. Newer QA, bug and log PRs already merged after them.
4. **Review PR #61** (Scout QA, Dec 19). Its bug drafts are already Ready tasks BUG-003 to BUG-005 below, so the three `specs/tasks/BUG-2026-12-19-*.md` drafts can be dropped from #61 before merging (or kept as history; they say Draft).
5. **T000 Handoff checks still open.** `docker compose up -d` then `psql -l` should list `autonomy_auth`, `autonomy_core`, `autonomy_rewards`. This blocks no task.
6. **Nightly runner PATH:** Probe's runner has no `flutter` on PATH (Flutter is at `D:\flutter\bin` on the dev laptop).

## Needs the team lead
1. **Should core-api also refuse staff tokens while `mustChangePassword` is true?** Spec 02 A4 says new staff "must change it at first login" and spec 06 says the web login sends them to change-password first. services/auth already refuses its own routes until the password is changed, but nothing in the specs says core-api must refuse them, and today core-api does not check. BUG-003 fixes only the web redirect. If the answer is yes, Atlas will add it to spec 03 and a Forge task. This changes what a staff user can do, so Atlas did not guess.
2. **Phases 5 to 7 are behind the plan dates** (AI chatbot Dec 10 to 12, Rewards app Dec 12 to 16, Claims, manager, admin and biometrics Dec 16 to 22) and have no task files yet. Atlas writes them next. Which phase goes first, and is any Should or Could story cut to keep Phase 8 (Jan 4 demo) on time? This changes what users see and what the course grades.

## Answers given this run
- Marked Done (merged to main): T007, T011, T012, T020, T021, T022, T024a, T025, T030, BUG-001 (Dec 4 to 10); T023, T026, T027, T031, T032, T060, T061 (#56); T009, T013, T080, T081, T083 (#57); T033, T034, T039, T062, T063, T068 (#58); T084, T085a, T090a (#60); T036, T037, T038, T065, T066, T069, T086, T087, T090b (#62).
- Set Ready: T033b (Needs T033, T034, T011, T014 all merged) and T115 (all 17 Needs merged). Both Forge.
- Scout's PR #61 has three major bug drafts. Atlas re-checked each one on main `eab04d3` (Scout tested `8d3137f`). All three are still there: `apps/web/src/app/guard.ts` never reads `mustChangePassword`, `signOut` leaves the guard's `?next=`, and the AppShell `<nav>` is still `flex-1 flex-wrap`. They are now Ready tasks BUG-003, BUG-004 and BUG-005 for Pixel. The five minor rows in #61 are not tasks yet (only blocker and major become tasks).
- BUG-002 (root `npm test` has no script) came from board PRs #55 and #59, which never merged. Root package.json on main still has no `test` script, so it is added here as Ready for Forge.
- No task is Blocked and no task file has an open question.
- No Ready task for Atlas, so Atlas took no build task this run.

## Ready, start now (all Needs merged)
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [BUG-002](../../specs/tasks/BUG-002-root-test-script.md) Root `npm test` has no test script | 1 | T3 | Forge | T000, T003 to T006 (merged) |
| [T033b](../../specs/tasks/T033b-chat-attachments-api.md) Chat attachments API (B5) | 3 | T1 | Forge | T033, T034, T011, T014 (merged) |
| [T115](../../specs/tasks/T115-staging-deploy.md) Staging deploy on the free hosts | 2 | T2 | Forge | all merged |
| [BUG-003](../../specs/tasks/BUG-003-staff-must-change-password.md) Staff with mustChangePassword can skip /change-password (major) | 2 | T2 | Pixel | T060, T061 (merged) |
| [BUG-004](../../specs/tasks/BUG-004-signout-next-param.md) Sign out keeps the old role's `?next=`, next user gets 403 (major) | 2 | T2 | Pixel | T060, T061 (merged) |
| [BUG-005](../../specs/tasks/BUG-005-appshell-phone-header.md) AppShell header breaks at 375 to 390px (major) | 2 | T2 | Pixel | T060 (merged) |

Forge: BUG-002 first (small, unblocks Probe's nightly), then T033b, then T115. Pixel: BUG-003, then BUG-004, then BUG-005, one at a time (all three edit `apps/web/src/app/**`).

## Ready, waiting on Needs
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [T063b](../../specs/tasks/T063b-web-chat-attachments.md) Web chat attachments (B5) | 3 | T2 | Pixel | T063 (merged), T068 (merged), T033b |
| [T085c](../../specs/tasks/T085c-mobile-chat-attachments.md) Mobile chat attachments (B5) | 3 | T2 | Flutterby | T085a (merged), T090a (merged), T033b |
| [T116](../../specs/tasks/T116-demo-deploy.md) Demo deploy and local fallback | 8 | T2 | Forge | T115, T110, T111 |
| [T117](../../specs/tasks/T117-signed-apks.md) Signed release APKs for the demo | 8 | T2 | Flutterby | T116, T091, T100 |

T110, T111, T091 and T100 have no task files yet (Phases 5 to 7, see "Needs the team lead" item 2).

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
| [BUG-001](../../specs/tasks/BUG-001-lint-fixtures-windows.md) lint:fixtures fails on Windows | Atlas | #39 | Dec 4, 2026 |
| [T022](../../specs/tasks/T022-staff-accounts.md) Staff accounts, roles, must-change-password | Forge | #40 | Dec 5, 2026 |
| [T025](../../specs/tasks/T025-auth-acceptance.md) Auth acceptance suite for A1 and A3 | Probe | #43 | Dec 5, 2026 |
| [T024a](../../specs/tasks/T024a-service-token.md) Service accounts and POST /service/token | Forge | #47 | Dec 10, 2026 |
| [T030](../../specs/tasks/T030-core-jwt-plugin.md) core-api JWT plugin | Forge | #49 | Dec 10, 2026 |
| [T023](../../specs/tasks/T023-directory-outbox.md) Directory outbox to core-api | Forge | #56 | Dec 17, 2026 |
| [T026](../../specs/tasks/T026-assignment.md) Agent assignment and waiting queue | Forge | #56 | Dec 17, 2026 |
| [T027](../../specs/tasks/T027-availability-limits.md) Availability and client limits | Forge | #56 | Dec 17, 2026 |
| [T031](../../specs/tasks/T031-directory-projection.md) Directory projection | Forge | #56 | Dec 17, 2026 |
| [T032](../../specs/tasks/T032-access-module.md) Access module and authorization matrix test | Forge | #56 | Dec 17, 2026 |
| [T060](../../specs/tasks/T060-web-shell.md) Web shell | Pixel | #56 | Dec 17, 2026 |
| [T061](../../specs/tasks/T061-web-auth-screens.md) Web landing, login and register | Pixel | #56 | Dec 17, 2026 |
| [T009](../../specs/tasks/T009-design-tokens.md) Design tokens for web and Flutter | Pixel | #57 | Dec 19, 2026 |
| [T013](../../specs/tasks/T013-seed-data.md) Seed scripts and docs/seed-readme.md | Seedling | #57 | Dec 19, 2026 |
| [T080](../../specs/tasks/T080-dart-shared-client.md) dart_shared client, models, token storage, premium | Flutterby | #57 | Dec 19, 2026 |
| [T081](../../specs/tasks/T081-mobile-shell.md) Mobile shell | Flutterby | #57 | Dec 19, 2026 |
| [T083](../../specs/tasks/T083-mobile-auth-screens.md) Mobile sign-in and register | Flutterby | #57 | Dec 19, 2026 |
| [T033](../../specs/tasks/T033-chat-rest.md) Chat REST | Forge | #58 | Dec 19, 2026 |
| [T034](../../specs/tasks/T034-chat-socket.md) Chat socket | Forge | #58 | Dec 19, 2026 |
| [T039](../../specs/tasks/T039-dashboard.md) Dashboard API | Forge | #58 | Dec 19, 2026 |
| [T062](../../specs/tasks/T062-web-client-dashboard.md) Web client dashboard | Pixel | #58 | Dec 19, 2026 |
| [T063](../../specs/tasks/T063-web-client-chat.md) Web client chat | Pixel | #58 | Dec 19, 2026 |
| [T068](../../specs/tasks/T068-web-agent-desk.md) Web agent desk | Pixel | #58 | Dec 19, 2026 |
| [T084](../../specs/tasks/T084-mobile-client-dashboard.md) Mobile client home | Flutterby | #60 | Dec 19, 2026 |
| [T085a](../../specs/tasks/T085a-mobile-client-chat.md) Mobile client chat | Flutterby | #60 | Dec 19, 2026 |
| [T090a](../../specs/tasks/T090a-mobile-agent-home.md) Mobile agent home | Flutterby | #60 | Dec 19, 2026 |
| [T036](../../specs/tasks/T036-estimates.md) Estimates | Forge | #62 | Dec 19, 2026 |
| [T037](../../specs/tasks/T037-estimate-review.md) Estimate review and approval | Forge | #62 | Dec 19, 2026 |
| [T038](../../specs/tasks/T038-policies.md) Policies and schedules | Forge | #62 | Dec 19, 2026 |
| [T065](../../specs/tasks/T065-web-client-estimate.md) Web client estimate | Pixel | #62 | Dec 19, 2026 |
| [T066](../../specs/tasks/T066-web-client-policy.md) Web client policy | Pixel | #62 | Dec 19, 2026 |
| [T069](../../specs/tasks/T069-web-agent-estimates.md) Web agent estimates | Pixel | #62 | Dec 19, 2026 |
| [T086](../../specs/tasks/T086-mobile-estimate.md) Mobile estimate | Flutterby | #62 | Dec 19, 2026 |
| [T087](../../specs/tasks/T087-mobile-policy.md) Mobile policy | Flutterby | #62 | Dec 19, 2026 |
| [T090b](../../specs/tasks/T090b-mobile-agent-estimates.md) Mobile agent estimates | Flutterby | #62 | Dec 19, 2026 |
