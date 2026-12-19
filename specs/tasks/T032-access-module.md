# T032 Access module and generated authorization matrix test
Status: Done. Merged to main (PR #56, built by Claude for Forge/Pixel) Dec 17, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T1          Agent: Forge
Stories: A2             Needs: T030, T031
Branch: agent/T032-access-module
Specs to read: 03 section 5; 02 section 2; decision A5; contract `x-roles`
Owns:
- `services/core-api/src/access/**`
- `services/core-api/test/matrix/**`
Do not touch: anything else, especially:
- other core-api modules
- `services/core-api/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `can(user, action, resource)` using role and reports_to from the projection.
2. Return 404, not 403, where existence would leak (A5).
3. Generate the matrix test (role x endpoint x own/other) from `x-roles`.
Done when:
- [x] Matrix test passes for all current routes.
- [x] Matrix test fails if a route has no `x-roles`.
- [x] Another user's record returns 404 where A5 applies.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: new `services/core-api/src/access/`. `can.ts`: `can(actor, action, resource, ctx)` returns allow, forbidden or not_found from the directory projection (Client own only; Agent assigned clients; Manager their agents and those agents' clients, chat only with an Open escalation; Admin all accounts, never chat). Records outside reach are not_found (A5). `allowRoles(...roles)` preHandler (after `app.authenticateUser`) loads the live caller from `directory_users` (unknown or deactivated: 401) and checks the role (403); `assertCan(req, action, resource)` throws 403 or 404. `contract.ts` reads operations, x-roles and x-scope from openapi.yaml without a YAML dependency.
- Matrix (`test/matrix/matrix.test.ts`): for every core-api operation that is registered, calls it as no token, Client, Agent, Manager, Admin and service key, and checks 401/403 exactly when the caller is outside x-roles. Also fails when a registered route has no x-roles in the contract. Uses its own `autonomy_core_matrix_test` database and a local JWKS server; skips without Postgres. `test/matrix/access.test.ts` covers the hierarchy and A5 rules.
- How new routes use it: `preHandler: [app.authenticateUser, allowRoles('Client')]`, then `await assertCan(req, 'read', { kind: 'client', clientId })`. The auth plugin must be registered in the module (see modules/directory/routes.ts).
- Left: own/other record cases in the generated matrix use one placeholder id; when id routes land, add fixtures so the matrix also checks own vs other records per route.
