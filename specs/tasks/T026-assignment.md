# T026 Agent assignment and waiting queue
Status: Done. Merged to main (PR #56, built by Claude for Forge/Pixel) Dec 17, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T1          Agent: Forge
Stories: A1, A4             Needs: T022, T023
Branch: agent/T026-assignment
Specs to read: 02 A1, A4; 03 section 5.1; 04 users; decisions A7, M1, K7
Owns:
- `services/auth/src/modules/assignment/**`
- `services/auth/test/assignment/**`
- Widened Dec 17 (Claude, needs owner OK in the PR): `services/auth/src/modules/register/assignment.ts` (step 4, replace the stub), `login/store.ts` (pass the registration transaction to the hook) and `accounts/store.ts` (re-run the queue on the triggers in step 3).
Do not touch: anything else, especially:
- other auth modules
- `services/auth/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Assignment rule in one transaction with the client-count check.
2. Set `waiting_since` when no agent fits; emit `client.waiting` and `user.reassigned` events.
3. Re-run on: agent set Available, new or activated agent, limit raised, client reassigned away.
4. Replace the T020 stub hook.
Done when:
- [x] Fewest clients wins; ties go to the oldest account.
- [x] Away or full agents are skipped.
- [x] Two simultaneous registrations cannot overfill an agent (concurrency test).
- [x] Waiting clients are served oldest first when room appears.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: new `services/auth/src/modules/assignment/assign.ts`: `pickAgent` (Active, Available, fewer Active clients than max_clients or the default 10; fewest clients, then oldest account), `assignNewClient` (registration hook), `serveQueue` (waiting clients oldest first while an agent has room; sets reports_to, clears waiting_since, writes `user.reassigned`). Every path takes one transaction advisory lock, so counts never race. `register/assignment.ts` now uses the real hook; the hook gets the registration transaction. `accounts/store.ts` serves the queue when an agent is created, reactivated, set Available, gets a new limit or role, or a reports_to changes (client moved away).
- Events: registration writes `user.created` plus `client.waiting` when nobody fits (T023); queue assignments write `user.reassigned`.
- Checks: Postgres up, then in services/auth `npm test` (11 files, 111 tests pass Dec 17). `test/assignment` has its own database; the concurrency test fails if the lock is removed (checked).
- Left: the client reassign route (`/internal/users/{id}/reassign`) is a later task; it should call the accounts store update so the queue re-runs. The default limit is the constant 10 until an Admin setting exists (spec mentions it, no table yet).
