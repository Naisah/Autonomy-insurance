# Security Review (`T120`)

Date: 2026-12-20
Scope: `services/auth`, `services/core-api`, `services/rewards-api`, `apps/web`, `apps/mobile`, `apps/rewards`

## Checks Run & Findings

| Check | Result | Evidence / Notes |
|---|---|---|
| Authorization matrix (`x-roles`) | **PASS** | `services/core-api/test/matrix/matrix.test.ts` and `access.test.ts` (10 tests passed): every implemented route enforces `x-roles` on the server. |
| Service key vs. user token isolation | **PASS** | `services/core-api/test/rewards/rewards.test.ts`: user tokens are rejected on `POST /api/rewards/results`; service tokens are rejected on client routes (`/me/reward-effects`). `services/rewards-api/test/rewards.test.ts`: `core-api` audience and non-Client roles are rejected on `/rewards/*`. |
| Reward fields & payout date hidden from staff | **PASS** | Static scan of `services/core-api/src/modules/claims-review/**` and `estimate-review/**` confirms zero occurrences of `rewardNote`, `rewardStatus`, `rewardPoints`, `payoutDelayDays`, `payoutDueDate`, or `reasonLabel` in staff DTOs (`toClaimStaff`, `toPolicyStaffDto`). |
| Admin code never reads chat tables | **PASS** | Static scan of `services/core-api/src/modules/settings/**` and `dashboard/**` (`adminDashboard`) confirms zero imports or queries on `conversation`, `message`, `aiConversation`, or `aiMessage`. |
| SSO & PKCE isolation | **PASS** | `services/auth/test/sso/sso.test.ts` (2 tests passed): `/sso/authorize` is Client-only (403 for staff), code is single-use with 60s TTL, PKCE `S256` verifier required, and parent logout revokes child `RewardsApi` sessions. |
| Password & biometric rules | **PASS** | Passwords exist only in `services/auth` as `argon2id` hashes; biometric unlock (`apps/mobile/lib/features/biometric/biometric_lock.dart`) is device-only and expired sessions require password fallback. |
| Log hygiene | **PASS** | Static scan of `services/*/src/**/*.ts` found zero `console.log` calls; Fastify logger redacts `req.headers.authorization` and `req.headers.cookie`. |

## Open / Accepted Items
- `T033b` (chat attachments, B5) is pending implementation; PR #65 was unblocked with Option (a) (`@fastify/multipart`) and will undergo Sentinel review when implemented.
- `services/core-api/knowledge/*.md` (15 FAQ files) still require a human review for legal/financial advice wording before final submission.

## Recheck, Dec 23, 2026 (routes and screens added since Dec 20)
| Check | Result | Evidence / Notes |
|---|---|---|
| `PUT /internal/users/{id}/reports-to` (auth, new) | **PASS** | Service token only: `verifyServiceToken` requires audience `auth`, the issuer, an unexpired token, scope `users:reassign`, and refuses user tokens (`sid` or `role` present). No token gives 401, a wrong token or scope 403. `services/auth/test/accounts/accounts.test.ts` (3 tests). The secret for account `core-api-auth` comes from local `.env` only. |
| `GET /rewards/steps` (rewards-api, new) | **PASS** | Same `authenticateClient` hook as the other `/rewards/*` routes (Client role, `rewards-api` audience); range limited to 93 days. `services/rewards-api/test/rewards.test.ts`. |
| Manager reassign (core-api) | **PASS** | Calls auth through the internal route above with a service token, so auth stays the single writer of `reports_to` (K7). `services/core-api/test/escalation/reassign.test.ts`. |
| Admin screens (Roles, Reports, Settings) | **PASS** | `GET /dashboard` for Admin uses `count(*)` on `conversations` and `messages` only, which spec 04 allows ("reports use count(*) only"); no admin screen shows chat content. The earlier line above that says dashboard has zero chat-table queries is too strict: it counts, it never reads content. |
| Staff screens and reward data | **PASS** | No agent or manager screen renders `rewardNote`, `rewardStatus`, `payoutDueDate` or `payoutDelayDays`. Admin Settings edits `payoutDelayDays` as a reward rule, which is the Admin's setting (spec 02 section 6). |
| Log hygiene | **PASS** | Rescan of `services/*/src/**/*.ts`: zero `console.log` calls. |
