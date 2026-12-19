# T024a Service accounts and POST /service/token
Status: Done. Merged to main (PR #47, Forge) Dec 10, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T1          Agent: Forge
Stories: A2, G4             Needs: T021
Branch: agent/T024a-service-token
Specs to read: 03 sections 4 and 9.2; 04 service_accounts; 05 decision C6; contract tag auth
Owns:
- `services/auth/src/modules/service-token/**`
- `services/auth/test/service-token/**`
Do not touch: anything else, especially:
- other auth modules
- `services/auth/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `POST /service/token`: service account id and secret in, short-lived RS256 token out, with audience and scopes. Lifetime 15 minutes, `scope` claim, no refresh token (spec 03 section 4).
2. Secrets stored only as hashes in service_accounts.
3. Scopes: directory delivery (T023), `reward:read-effects` (C6), the results-posting scope for rewards-api and `rewards:close-period` (Q12).
4. Service tokens carry no user role and are rejected on user routes.
Done when:
- [x] Valid id and secret return a token with the right audience and scopes.
- [x] Wrong secret returns 401.
- [x] A service token on a user route is rejected.
- [x] Only the secret hash is in the database.
Notes:
- New split from T024 (docs/implementation-plan.md section 9); spec 07 updated in PR #2.
- `/internal/users/{id}/reports-to` and SSO stay in T024b (Phase 6).
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: new module `services/auth/src/modules/service-token/` (routes, store, token) and tests in `services/auth/test/service-token/`. `POST /service/token` takes `{clientId, clientSecret}` (contract names; clientId = service account `name`), checks the argon2id `secret_hash`, returns `{accessToken, expiresInSeconds: 900, scopes}`. Token claims: `sub` (account id), `aud` (account audience), `scope` (space separated), `iss`, `iat`, `exp`. No role, no sid, no refresh token. Signed with the same AUTH_JWT_PRIVATE_KEY and kid as user tokens, so the JWKS verifies it. Unknown id and wrong secret give the same 401 (a dummy hash is verified for unknown ids).
- Key separation: user routes require `role` and `sid`, so `verifyAccessToken` rejects service tokens (tested on `/auth/me`). core-api's own rejection of user tokens on service routes belongs to T030/T032.
- Scopes and audience live in the service_accounts rows (seed data, T013); this task does not hard-code them. The seed script creating accounts is not part of this task.
- Run checks: `npm ci && npx prisma generate --schema services/auth/prisma/schema.prisma`, then in services/auth `npm test` (43 tests pass, 5 new) and `npx tsc --noEmit`; from root `npm run contract:check` (passes).
- Left: Prisma-backed store not run against a real Postgres (tests use an in-memory store). docs/agent-log.md and ai-use-log.md rows left to the log automation (docs/** not in Owns).
