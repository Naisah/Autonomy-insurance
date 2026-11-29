# T021 Refresh rotation, logout, /auth/me, JWKS
Status: In review. Specs 00 to 07 Approved Nov 26, 2026 (PR #2). Start only when PR #2 and every task in Needs are merged to main.
Phase: 2
Tier: T1          Agent: Forge
Stories: A3             Needs: T020
Branch: agent/T021-session-jwks
Specs to read: 02 A3; 03 section 4; 04 sessions, refresh_tokens; decision A4; contract tag auth
Owns:
- `services/auth/src/modules/session/**`
- `services/auth/src/modules/jwks/**`
- `services/auth/test/session/**`
- `services/auth/test/jwks/**`
Do not touch: anything else, especially:
- other auth modules
- `services/auth/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Refresh rotation with reuse detection.
2. Logout and logout-all.
3. `GET /auth/me`.
4. JWKS endpoint for offline verification.
5. Web gets the refresh token in an httpOnly cookie; mobile gets it in the body (A4).
Done when:
- [ ] Reusing an old refresh token revokes the session.
- [ ] Logout-all revokes every session.
- [ ] A token verifies offline against the JWKS.
- [ ] Web response sets the cookie; mobile response has the token in the body.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `modules/session` (POST /auth/refresh, /auth/logout, /auth/logout-all, GET /auth/me; Prisma `SessionStore` with an override hook for tests) and `modules/jwks` (GET /.well-known/jwks.json, offline RS256 verify). Refresh rotates in one transaction and sets `used_at`; a used token revokes the session, its refresh tokens and its SSO child sessions. Deactivated users lose the session on refresh. Web: `ai_refresh` httpOnly cookie (Path=/auth); mobile: token in body. Source of the presented token decides which one (body wins over cookie). Logout and logout-all clear the cookie.
- Key sharing: `login/tokens.ts` (not owned) keeps its signing key private. `jwks/keys.ts` loads first (modules load in sorted order). Without `AUTH_JWT_PRIVATE_KEY` it generates a key and publishes it through that env var, so JWKS and signing use the same key. Production must set `AUTH_JWT_PRIVATE_KEY`. A later task may move key handling into one shared file.
- Run: `npm ci --ignore-scripts && cd services/auth && npx vitest run` (38 tests pass, 13 new in test/session). `tsc --noEmit` shows only the existing "no PrismaClient export" errors until `prisma generate` runs; the Prisma store code is not run against a real database here.
- Left: no real-database test of the Prisma store (needs a DB); access tokens stay valid up to 15 min after refresh-time deactivation but /auth/me and logout check the session and user status on every call.
