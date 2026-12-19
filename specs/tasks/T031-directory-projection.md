# T031 Directory projection and /internal/directory-events
Status: Done. Merged to main (PR #56, built by Claude for Forge/Pixel) Dec 17, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T1          Agent: Forge
Stories: A2             Needs: T011, T023
Branch: agent/T031-directory-projection
Specs to read: 03 sections 3.1 and 5; 04 directory_users; decision A2
Owns:
- `services/core-api/src/modules/directory/**`
- `services/core-api/test/directory/**`
Do not touch: anything else, especially:
- other core-api modules
- `services/core-api/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `POST /internal/directory-events` (service token only).
2. Apply events by per-user version.
3. Handle deactivation, `agent.availability` and `client.waiting`.
Done when:
- [x] Out-of-order versions are ignored.
- [x] Deactivation is visible in the projection.
- [x] `agent.availability` and `client.waiting` events are applied.
- [x] A user token is rejected.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: new `services/core-api/src/modules/directory/` only. `routes.ts`: `POST /internal/directory-events` registers the auth plugin and uses `authenticateService('directory:write')`, so user tokens get 401 and other scopes 403. Body is validated with zod (contract DirectoryEvent, max 100). `store.ts`: each event in its own transaction under a per-user advisory lock; an event at or below the stored version is ignored; first sight creates the row, later events update the snapshot fields; `user.deactivated` forces status Deactivated; `client.waiting` creates one `NoAgentAvailable` notification for the Admin and every Active Manager (body has no names).
- Checks: Postgres up, then in services/core-api `npx prisma generate` and `npm test`. The suite uses its own `autonomy_core_directory_test` database and skips without Postgres.
- Left: `ClientAssigned` notifications for agents are optional in spec 04 and not built. Seed data still inserts directory rows directly (T013).
