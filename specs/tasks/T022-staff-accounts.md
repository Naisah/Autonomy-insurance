# T022 Staff accounts, roles, must-change-password
Status: Done. Merged to main (PR #40, Forge) Dec 5, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T2          Agent: Forge
Stories: A4             Needs: T021
Branch: agent/T022-staff-accounts
Specs to read: 02 A4; 03 section 5; 04 users; contract tag users
Owns:
- `services/auth/src/modules/accounts/**`
- `services/auth/test/accounts/**`
Do not touch: anything else, especially:
- other auth modules
- `services/auth/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `GET/POST /users`, `PATCH /users/{id}`.
2. Change password and the must-change-password flow.
3. Role and parent validation (Agent needs a Manager).
Done when:
- [x] Only Admin may create accounts; non-admin gets 403.
- [x] Creating an Agent without a Manager fails.
- [x] A deactivated user cannot log in.
- [x] A user with must-change-password must change it before other routes work.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `services/auth/src/modules/accounts/` (store.ts, routes.ts) and `services/auth/test/accounts/` (accounts.test.ts, memory-accounts-store.ts). Routes: GET/POST /users, GET/PATCH /users/{id}, POST /auth/change-password.
- Rules: only Admin creates (403 otherwise); Agent needs an active Manager as reportsTo, Manager defaults to the calling Admin; temporary password follows the A1 rule; staff start with mustChangePassword = true and a 10-client default limit (spec 04). Manager sees own agents and their clients, and may only change maxClients of own-team agents. Deactivating revokes all sessions (login and session stores already refuse non-Active users). Change-password revokes the other sessions and clears the flag.
- Must-change gate: `/users*` return 403 (fields.mustChangePassword) until the password is changed. Other auth modules (/auth/me, logout, refresh) are outside Owns and are not gated; if they must be, a follow-up task is needed.
- Tests run: `npm ci`, then in services/auth `npm test` gives 5 files passed, 63 tests passed; `npx prisma generate` then `npx tsc --noEmit -p .` is clean.
- Lens fixes: added a test that a correct-password login on POST /auth/login returns 401 for a deactivated user (the older test also covers the session revoke).
- Left: Sentinel review and human merge (services/auth is high-risk). Assignment re-run on create/activate and directory outbox events belong to T026/T023.
