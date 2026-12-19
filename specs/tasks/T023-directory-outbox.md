# T023 Directory outbox to core-api
Status: Done. Merged to main (PR #56, built by Claude for Forge/Pixel) Dec 17, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T1          Agent: Forge
Stories: A2             Needs: T022, T024a
Branch: agent/T023-directory-outbox
Specs to read: 03 sections 3.1 and 5; 04 auth_events; decision A2
Owns:
- `services/auth/src/modules/directory/**`
- `services/auth/test/directory/**`
- Widened Dec 17 (Claude, needs owner OK in the PR): `services/auth/src/modules/login/store.ts` and `services/auth/src/modules/accounts/store.ts`, only to call the outbox inside their existing transactions. Step 1 cannot be done from the directory module alone; a database trigger would need `prisma/**`.
Do not touch: anything else, especially:
- other auth modules
- `services/auth/prisma/**`
- other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Write `auth_events` in the same transaction as each user change.
2. Worker gets a service token (T024a) and posts events to core-api `/internal/directory-events` in order.
3. Each event has a per-user version.
4. Retry failed deliveries with backoff.
Done when:
- [x] Events are delivered in order.
- [x] Duplicates are ignored by version (receiver contract test).
- [x] A failed delivery is retried and later succeeds.
- [x] A user change that rolls back writes no event.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: new `services/auth/src/modules/directory/` (outbox.ts writes an event inside the caller's transaction; worker.ts delivers; routes.ts starts the worker on server ready). `login/store.ts` registerClient writes `user.created` and, for a waiting client, `client.waiting`. `accounts/store.ts` create writes `user.created` (now in a transaction); update writes `user.deactivated`, `user.reassigned`, `agent.availability` and/or `user.updated` for the fields that changed. Change-password writes nothing (no directory field).
- Event = contract DirectoryEvent: type, userId, version, occurredAt, user snapshot (fullName, role, reportsTo, status, availability, maxClients; never email or password). Version = 1 + the user's last event version, under a per-user transaction advisory lock, so concurrent writers get gapless versions.
- Worker: oldest first (created_at, version, id), up to 100 per POST to `${CORE_API_URL}/internal/directory-events` with an in-process service token (aud core-api, scope directory:write, signed with the auth key like T024a). Non-2xx or network error leaves the batch undelivered and backs off 1 s, 2 s, 4 s up to 60 s. Runs only when CORE_API_URL is set and DIRECTORY_WORKER is not `off`. Logs counts and error class only.
- Checks: Postgres up, then in services/auth `npm test` (9 files, 97 tests pass on Dec 17). The DB suite uses its own `autonomy_auth_directory_test` database and skips without Postgres.
- Left: core-api receiver (T031) must ignore versions at or below the stored one; the receiver contract is simulated in worker.test.ts. Assignment events beyond registration (re-runs) come with T026.
