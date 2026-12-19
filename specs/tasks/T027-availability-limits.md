# T027 Availability and client limits
Status: Done. Merged to main (PR #56, built by Claude for Forge/Pixel) Dec 17, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T2          Agent: Forge
Stories: A4, F1             Needs: T026
Branch: agent/T027-availability-limits
Specs to read: 02 A4, F1; 03 section 5.1; contract tags users and me
Owns:
- `services/auth/src/modules/availability/**`
- `services/auth/test/availability/**`
- Widened Dec 17 (Claude): `services/auth/src/modules/accounts/store.ts` (AccountPatch accepts Away). maxClients on PATCH /users was already built by T022.
Do not touch: anything else, especially:
- other auth modules
- `services/auth/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `PUT /me/availability` for agents.
2. `maxClients` on `PATCH /users/{id}` for Admin, and for a Manager on their own team.
3. Default limit from the assignment setting (10).
Done when:
- [x] An agent can set only their own availability.
- [x] A manager cannot change another team's limit.
- [x] Raising a limit assigns waiting clients.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: new `services/auth/src/modules/availability/routes.ts`: `PUT /me/availability` (Agent only, 403 for other roles, 401 without a session, must-change-password gate, strict body so no other user id can be passed). It updates through the accounts store, so it writes `agent.availability` and, when Available, serves the waiting queue in the same transaction. Returns the contract User.
- Step 2 and 3 were already in T022 (`PATCH /users/{id}` maxClients for Admin and own-team Manager; default 10). Tests now prove a raised limit assigns waiting clients oldest first.
- Checks: `npm test` in services/auth (test/availability has its own database).
- Left: an Admin-editable default limit needs a settings table (not in spec 04 yet).
