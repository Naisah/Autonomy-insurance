# Task board

Kept by Atlas. Updated Dec 5, 2026 (board run, am, fifth pass). Specs 00 to 07 Approved Nov 26, 2026. A Ready task starts once its Needs are merged.

Today in one line: no merges since the fourth pass. Stride rechecked T008 (#44) after the Android licenses were accepted: the toolchain is green but the emulator stays offline, so T008 is still Blocked on a person. Both Forge PRs (#47, #49) wait only on Sentinel and a human merge. Atlas has no Ready task of its own. This PR replaces board PRs #38, #46, #48, #50 and #52.

## In progress
(none)

## In review
| Task | Agent | PR | State |
|---|---|---|---|
| [T024a](../../specs/tasks/T024a-service-token.md) Service accounts and POST /service/token | Forge | #47 | Lens approved (Dec 4, 20:47; 43 auth tests pass, tsc clean, contract:check passes). Needs Sentinel and a human merge (services/auth, T1, `needs-human`). Unblocks T023. |
| [T030](../../specs/tasks/T030-core-jwt-plugin.md) core-api JWT plugin | Forge | #49 | Lens approved on head 3645a79 (Dec 5, 01:00 UTC). Needs Sentinel and a human merge (token code, T1, `needs-human`). Unblocks T032 together with T031. |

## Blocked
| Task | Agent | PR | On what |
|---|---|---|---|
| [T008](../../specs/tasks/T008-rewards-scaffold.md) Scaffold apps/rewards | Stride | #44 (draft) | `flutter test` passes (3/3), `flutter analyze` clean. Rechecked Dec 5, 02:49 UTC: licenses accepted and `flutter doctor` green, but the AVD shows `emulator-5554 offline` and `assembleDebug` hangs. Needs a person (see "Waiting for a human" item 1). Lens (Dec 4, 17:42): verify or waive in the task file. |

## Waiting for a human (not product questions)
1. **T008 emulator launch (PR #44).** Android licenses are now accepted and `flutter doctor` is green. It still fails inside the runner (Dec 5): `Medium_Phone_API_37.0` shows as `emulator-5554 offline`, disappears after an ADB restart, and `flutter build apk --debug` hangs at `assembleDebug`. Please cold-boot the AVD from Android Studio (Device Manager, "Cold Boot Now"), then run `flutter run` in `apps/rewards` from a normal terminal and tick the line, or waive it as was done for T007. Then take the PR out of draft.
2. **T007 emulator launch was never confirmed** (merged Dec 4 with the line open). The same host-terminal `flutter run` in `apps/mobile` would close it. T081 will also check it.
3. **High-risk PRs need Sentinel and a human merge:** T024a (#47, unblocks T023, then T026 and T031) and T030 (#49). Both have Lens approval.
4. **T000 Handoff checks still open.** `docker compose up -d` then `psql -l` should list `autonomy_auth`, `autonomy_core`, `autonomy_rewards`. Tick "PR template shows". Neither blocks other tasks.
5. **Old PRs to close:** #36 (bug log Nov 29, superseded by merged #37), #27 (QA Nov 28) and #28 (logs Nov 28), stale with Lens "changes needed" since Nov 29. **Board PRs #38, #46, #48, #50 and #52 are replaced by this PR**; please close all five. Pixel's #51 (T009 question only) is carried here with the answer; close it too.
6. **Ready work with no commits since Dec 4:** T013 (Seedling, #42 draft) and T080 (Flutterby, #41 draft). T009 (Pixel) is Ready again after the answer below. Please start those bots; T009 and T080 gate the whole web and mobile shell chain.

## Needs the team lead
(none this run)

## Answers given this run
- T008 (#44, commit 1a3c25e) reopened its question after the licenses were accepted. It is an environment problem (AVD offline, Gradle hang in the runner), not a spec question, so it stays under "Waiting for a human" item 1. No other activity since the fourth pass: no merges, no new reviews on #47 or #49, no new bug-log rows and no BUG-* drafts, so no new bug tasks.
- Carried from #52 (not merged), below.
- T009 (Pixel, PR #51) asked whether it may edit `apps/web/tailwind.config.ts` to register the theme. Yes: Owns now lists that file, limited to `theme.extend` importing from `apps/web/src/theme`; `content` and `plugins` stay as they are. No other task owns the file. Status back to Ready.
- T030 (#49) got "Lens: approve" (Dec 5, 01:00 UTC). No new merges to main since the third pass (#50), no new bug-log rows and no BUG-* drafts, so no new bug tasks.
- Carried from #50 (not merged), below.
- Merged since board PR #48 was opened: #40 (T022) and #43 (T025), both Dec 5. Both task files set to Done. Neither releases a new task by itself: T023 still waits on T024a (#47), and T026 waits on T023.
- New PR #49 (T030, Forge): moved from Ready to In review.
- Bug log and QA on main: no new rows since the Dec 4 nightly (#37) and Scout's Dec 4 report (#45). No BUG-* drafts from Scout, so no new bug tasks. BUG-002 (root `npm test`) is still Ready for Forge.
- No task is Blocked on a spec question. T008 is blocked only on the environment check above.
- Carried from #48 (not merged): BUG-001 Done (#39); T024a moved to In review.
- Carried from #46 (not merged): T007 Done (#18); T009 (Pixel) and T080 (Flutterby) released. T013 questions answered (Owns widened to the `db:reset` and `prisma.seed` keys in the three service `package.json` files; task-file exception added; 199/599 only in core `reward_results` for past months; `service_accounts` empty). T080 Owns widened per decision Q7 (`pubspec.yaml`, `pubspec.lock`, `swagger_parser.yaml`, `tool/**`; each new dependency needs its reason in Notes). T008 emulator line moved to "Waiting for a human".
- Carried from #38 (not merged): T011, T012, T020 and T021 Done; BUG-002 Ready for Forge.
- Note for T023 and later auth tasks: T021's Handoff says the auth signing key is shared through `AUTH_JWT_PRIVATE_KEY` and production must set it.
- Earlier answers kept: Fastify 5 in all services (decisions row FW). T007 owner answers (`applicationId`s and base URL names) are in T008, T081 and T117 Notes; decisions log row still to be added on Atlas's next decisions PR.

## Ready, start now (all Needs merged)
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [BUG-002](../../specs/tasks/BUG-002-root-test-script.md) Root `npm test` has no script (blocker) | 1 | T3 | Forge | T000 (merged) |
| [T013](../../specs/tasks/T013-seed-data.md) Seed scripts and docs/seed-readme.md (continue #42) | 1 | T3 | Seedling | T010, T011, T012 (all merged) |
| [T009](../../specs/tasks/T009-design-tokens.md) Design tokens for web and Flutter (question answered, see #51) | 1 | T3 | Pixel | T006, T007 (both merged) |
| [T080](../../specs/tasks/T080-dart-shared-client.md) dart_shared: generated client, models, token storage, premium (continue #41) | 2 | T2 | Flutterby | T007, T001, T002, T014 (all merged) |

Forge: BUG-002 (small) while T024a (#47) and T030 (#49) wait for review; then T023 once #47 merges. Pixel: T009 unblocks T060 and T081. Flutterby: T080. Seedling: T013. Atlas has no Ready task of its own; BUG-001 is Done. Only one Claude bot at a time (Atlas or Forge).

## Ready, waiting on Needs
| Task | Phase | Tier | Agent | Needs |
|---|---|---|---|---|
| [T023](../../specs/tasks/T023-directory-outbox.md) Directory outbox to core-api | 2 | T1 | Forge | T022 (merged), T024a (in review, #47) |
| [T026](../../specs/tasks/T026-assignment.md) Agent assignment and waiting queue | 2 | T1 | Forge | T022 (merged), T023 |
| [T027](../../specs/tasks/T027-availability-limits.md) Availability and client limits | 2 | T2 | Forge | T026 |
| [T031](../../specs/tasks/T031-directory-projection.md) Directory projection and /internal/directory-events | 2 | T1 | Forge | T011 (merged), T023 |
| [T032](../../specs/tasks/T032-access-module.md) Access module and generated authorization matrix test | 2 | T1 | Forge | T030 (in review, #49), T031 |
| [T060](../../specs/tasks/T060-web-shell.md) Web shell: guards, refresh, states, toasts | 2 | T2 | Pixel | T006, T001, T014 (merged), T009 |
| [T061](../../specs/tasks/T061-web-auth-screens.md) Web landing, login and register | 2 | T2 | Pixel | T060, T020 (merged) |
| [T081](../../specs/tasks/T081-mobile-shell.md) Mobile shell: secure storage, refresh, role tabs, states | 2 | T2 | Flutterby | T007 (merged), T009, T080 |
| [T083](../../specs/tasks/T083-mobile-auth-screens.md) Mobile sign-in and register | 2 | T3 | Flutterby | T081, T020 (merged) |
| [T033b](../../specs/tasks/T033b-chat-attachments-api.md) Chat attachments API (B5) | 3 | T1 | Forge | T033, T034, T011 (merged), T014 (merged) |
| [T063b](../../specs/tasks/T063b-web-chat-attachments.md) Web chat attachments (B5) | 3 | T2 | Pixel | T063, T068, T033b |
| [T085c](../../specs/tasks/T085c-mobile-chat-attachments.md) Mobile chat attachments (B5) | 3 | T2 | Flutterby | T085a, T090a, T033b |
| [T115](../../specs/tasks/T115-staging-deploy.md) Staging deploy on the free hosts | 2 | T2 | Forge | T020, T021, T022, T025 (merged), T023, T024a (in review), T026, T027, T030 (in review), T031, T032, T060, T061, T080, T081, T083, T013 |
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
| [T022](../../specs/tasks/T022-staff-accounts.md) Staff accounts, roles, must-change-password | Forge | #40 | Dec 5, 2026 |
| [T025](../../specs/tasks/T025-auth-acceptance.md) Auth acceptance suite for A1 and A3 | Probe | #43 | Dec 5, 2026 |
