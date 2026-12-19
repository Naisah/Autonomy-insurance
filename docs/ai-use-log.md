# AI use disclosure log

| Date | Tool/agent | Task or spec | What it produced | Reviewed by |
|---|---|---|---|---|
| 2026-11-24 | Claude | specs/00-constitution.md, AGENTS.md, repo restructure, Stitch import | Foundation specs and repo layout | (pending) |
| 2026-11-24 | Claude | specs/01-agent-roster.md, specs/02-product-spec.md, design inventory fixes | Roster and product spec drafts | (pending) |
| 2026-11-26 | Claude | Sync of specs 00 to 07 to the updated logic; spec 02 rewrite; task patch (T014, T015, T026, T027, T049) | Patched specs and task list | (pending) |
| 2026-11-26 | Claude | docs/build-phases.md, docs/implementation-plan.md | Phase plan and spec-driven implementation plan with planning gaps and questions | (pending) |
| 2026-11-26 | Claude | docs/orca-bots.md, packages/contracts/openapi.yaml (draft) | Orca bot roles, models and automations; draft API contract for T014 | (pending) |
| 2026-11-29 | Claude (Forge) | T020 register and login (PR #29) | Register and login in services/auth: argon2id hashing, weak-password rule, lockout, RS256 access tokens, 25 tests | Lens (agent); Security approve comment; merged by Naisah |
| 2026-12-17 | Claude | T023 directory outbox (services/auth/src/modules/directory) | auth_events written in the user-change transaction, ordered delivery worker with retry, 14 tests | (pending) |
| 2026-12-17 | Claude | T026 assignment and waiting queue, T027 PUT /me/availability | Assignment under one advisory lock, queue served oldest first on every trigger, 14 tests | (pending) |
| 2026-12-17 | Claude | T031 directory projection (services/core-api/src/modules/directory) | Version-checked projection updates, waiting-client notifications, service-token-only route, 7 tests | (pending) |
| 2026-12-17 | Claude | T032 access module and authorization matrix (services/core-api/src/access, test/matrix) | can()/allowRoles/assertCan, contract-generated role matrix, 10 tests | (pending) |
| 2026-12-17 | Claude | T009 design tokens (apps/web/src/theme, packages/dart_shared/lib/theme, tailwind config) | One token source list for web and Flutter with a drift test; Flutter not compiled here | (pending) |
| 2026-12-17 | Claude | T060 web shell (apps/web/src/app, src/shared, e2e/shell.spec.ts) | Guarded routes per role, refresh-once API client, 403/expired/toast/skeleton states, 17 unit and 5 Playwright tests | (pending) |
| 2026-12-17 | Claude | T061 web landing, login, register (apps/web/src/features/landing, auth) | Screens from Stitch with lockout countdown, weak-password hint, 409 and change-password flow, 9 tests | (pending) |
| 2026-12-17 | Claude | T080 dart_shared client, tokens, premium | swagger_parser Dio client from the contract, Dart premium passing all T002 vectors, 29 Flutter tests | (pending) |
| 2026-12-17 | Claude | T081 mobile shell (apps/mobile/lib/app, lib/shared) | Secure token storage, refresh-once session, role tabs, expired and 403 states, 6 widget tests | (pending) |
| 2026-12-17 | Claude | T083 mobile sign-in and register (apps/mobile/lib/features/auth) | Screens from Stitch with generic error, lockout countdown, weak-password hint, 8 widget tests | (pending) |
| 2026-12-17 | Claude | T013 seed data (services/*/prisma/seed.ts, docs/seed-readme.md) | Demo data for every role and state with self-checks, same ids across three databases | (pending) |
| 2026-12-19 | Claude | Phase 3 task files (specs/tasks T033, T034, T039, T062, T063, T068, T084, T085a, T090a) | Written from specs/07 and docs/build-phases.md Phase 3 | (pending) |
| 2026-12-19 | Claude | T033 chat REST (services/core-api/src/modules/chat) | Conversations, history paging 30, send with dedupe, read and unread, uuidv7 ids, 12 tests; matrix test parser fixed for nested routes | (pending) |
| 2026-12-19 | Claude | T034 chat Socket.IO (services/core-api/src/modules/chat-socket, modules/_cors) | Handshake auth, join re-check, persist then emit, ack, access_revoked sweep, root CORS preflight fix, 10 tests | (pending) |
| 2026-12-19 | Claude | T039 dashboard (services/core-api/src/modules/dashboard) | One route, four role shapes, counts match lists, no reward fields, 7 tests | (pending) |
| 2026-12-19 | Claude | T062, T063, T068 web client dashboard, client chat, agent desk (apps/web/src/features) | Dashboard cards and empty states, live chat with offline queue, agent client list and availability; 21 unit tests and a live two-browser Playwright test | (pending) |
| 2026-12-19 | Claude | T084, T085a, T090a mobile client home, client chat, agent home (apps/mobile/lib/features/dashboard, chat, agent) | Dashboard cards, live chat over Socket.IO with offline queue and waiting state, agent counts, client list and availability; 18 new widget tests | (pending) |
| 2026-12-19 | Claude | Phase 4 task files (specs/tasks T036, T037, T038, T065, T066, T069, T086, T087, T090b) | Written from specs 02, 03, 06 and the contract | (pending) |
| 2026-12-19 | Claude | T036, T037, T038 estimates, review, policies (services/core-api/src/modules) | Server premium with breakdown, idempotent approve in one transaction with the schedule, effective due dates from status on the due date, demo pay, client dashboard filled; 27 tests | (pending) |
| 2026-12-19 | Claude | T065, T066, T069 web estimate, policy, agent review (apps/web/src/features) | Live premium from the shared formula, policy schedule chips and extension card, agent approve and request changes; 16 unit tests | (pending) |
| 2026-12-19 | Claude | T086, T087, T090b mobile estimate, policy, agent review (apps/mobile/lib/features) | Same screens on mobile with dart_shared premium; 12 widget tests | (pending) |
| 2026-12-19 | Claude | T042, T043 AI assistant and handoff (services/core-api/src/modules/ai, knowledge) | Providers, 15 FAQ entries drafted by AI (need a human check for advice), filter, rate limit, handoff summary; 13 tests with the fake provider | (pending) |
| 2026-12-19 | Claude | Session handoff note (docs/handoff-2026-12-19.md) | Done, in progress, next steps, open Gemini key question, known issues | (pending) |
| 2026-12-20 | Antigravity | T064 web AI tab (apps/web/src/features/client-ai) | AiChat component, /client/assistant route, handoff, 429/503 handling, clear confirm, 6 unit tests | (pending) |
| 2026-12-20 | Antigravity | T085b mobile AI tab (apps/mobile/lib/features/ai-chat, app/routes.dart) | HttpAiApi, AiChatScreen, ClientChatTabs two-segment switcher in routes.dart, 5 widget tests | (pending) |
| 2026-12-20 | Antigravity | Phase 6 Rewards (T024b, T044, T045, T050-T053, T091, T100, T102, T103) | Auth SSO with PKCE, core-api reward intake & effects, rewards-api steps/summary/outbox, mobile SSO authorizer, Rewards Flutter app (sign-in, home, status); unit & widget tests pass | (pending) |
| 2026-12-20 | Antigravity | Phase 7 Claims, Manager, Admin, Biometrics (T035, T040, T041, T046, T048, T049, T067, T070-T073, T082, T088, T089) | core-api preferences, notifications, settings, escalations, claims & claims-review; web profile, claims, agent claims, manager & admin consoles; mobile biometric gate, claims & profile; unit & widget tests pass | (pending) |
| 2026-12-20 | Antigravity | Phase 8 Hardening and demo (T110, T111, T112, T120) | Security review report, authorization matrix & static scans, UX checklist, demo reset script & presenter guide, Playwright role smoke tests | (pending) |
| 2026-12-20 | Antigravity | Audit bug fixes & wiring (BUG-2026-12-19-1/2/3, core-api port, web AI tab, mobile agent/claims/SSO, rewards SSO) | Fixed mustChangePassword guard, sign-out ?next= 403, AppShell mobile header, core-api default port 4002; wired web AI tab, mobile agent/Claims, file-claim dialog, Profile SSO, Rewards SSO dialog | (pending) |
