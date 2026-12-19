# T030 core-api JWT plugin
Status: Done. Merged to main (PR #49, Forge) Dec 10, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T1          Agent: Forge
Stories: X1, X2             Needs: T004, T021, T014
Branch: agent/T030-core-jwt-plugin
Specs to read: 03 sections 4, 5, 6, 13; 02 section 3
Owns:
- `services/core-api/src/plugins/auth/**`
- `services/core-api/test/plugins/auth/**`
Do not touch: anything else, especially:
- other core-api modules
- `services/core-api/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Verify tokens with a cached JWKS; check audience.
2. Rate limit and CORS.
3. Reject service tokens on user routes and user tokens on service-key routes.
Done when:
- [x] Expired token returns 401.
- [x] Wrong audience returns 401.
- [x] A token with the rewards-api audience is rejected.
- [x] A service token is rejected on user routes.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: new plugin in `services/core-api/src/plugins/auth/` (`index.ts` plugin, `jwks.ts` cached JWKS client, `verify.ts` RS256 check, `limits.ts` rate limit and CORS) plus tests in `test/plugins/auth/auth.test.ts`.
- Use: `await app.register(authPlugin)`; then `preHandler: app.authenticateUser` (sets `req.user`) or `app.authenticateService("reward:write")` (sets `req.service`). Options default to env `AUTH_JWKS_URL`, `JWT_ISSUER`, `JWT_AUDIENCE`, `CORS_ORIGIN`.
- Rules: user routes need `sid` and `role` and no `scope`; service routes need a `scope` claim and no `sid`/`role`. Wrong audience (incl. rewards-api), expiry, issuer, kid, signature or non-RS256 all give 401. Missing service scope gives 403. JWKS cached 5 min, refetch on unknown kid at most every 30 s, stale cache kept if auth is down.
- No new dependencies: verification uses node:crypto; rate limit (100 req/min per user from the verified token, per IP when there is no valid token, in memory) and exact-origin CORS are small hooks, because package.json is outside Owns.
- Check: `npm ci` at repo root, then in `services/core-api` run `npm test` (20 passed) and `tsc --noEmit`.
- Left: `app.ts` does not register the plugin (outside Owns). A later task must register it and apply the preHandlers to routes.
