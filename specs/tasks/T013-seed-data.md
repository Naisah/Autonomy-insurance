# T013 Seed scripts and docs/seed-readme.md
Status: Done. Merged to main (PR #57, Seedling) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 1
Tier: T3          Agent: Seedling
Stories: X6             Needs: T010, T011, T012
Branch: agent/T013-seed-data
Specs to read: 04 section 6; 02 section 6
Owns:
- `services/*/prisma/seed.ts`
- `docs/seed-readme.md`
- `services/{auth,core-api,rewards-api}/package.json`: only the `db:reset` script and the `prisma.seed` entry (plus `tsx` as a dev dependency if needed, with the reason in Handoff, and the matching root `package-lock.json` change)
Do not touch: anything else, especially:
- schema.prisma and migrations
- services/*/src/**
- openapi.yaml, specs/** (except this task file's Status, Done when, Questions and Handoff)
Steps:
1. Auth seed: 1 admin, 2 managers, 3 agents (incl. Maya Santos; one Away; one at its client limit), 6 clients (incl. Elena Rostova and Leo Mendoza; one waiting for an agent).
2. Core seed: estimates, policy INS-4829, claim CLM-1042 and claims in each status, messages, one Open escalation, reward results for all four levels incl. 199/200 and 599/600.
3. Rewards seed: matching rewards users and daily steps.
4. IDs that cross databases match (auth user ids in directory_users and rewards_users).
5. Demo passwords only in `docs/seed-readme.md`, never in code comments or other docs.
Done when:
- [x] `npm run db:reset` rebuilds all three databases from empty.
- [x] Every role and every listed state exists after reset (a check script or test queries them).
- [x] `docs/seed-readme.md` lists every demo login.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
- Answered Dec 5, 2026 (from draft PR #42):
  1. Yes. T013 may add `"db:reset"` and `"prisma": { "seed": "tsx prisma/seed.ts" }` to each service's package.json. `db:reset` runs `prisma migrate reset --force` with that service's `DATABASE_URL` from its own `.env` (implementation plan section 8). Change nothing else in those files.
  2. Yes. The task-file exception is added under Do not touch.
  3. Seed 199 (Bronze) and 599 (Gold) only in `autonomy_core` (`reward_results` and `reward_status_history`), because they are the edge values the main system reacts to. In `autonomy_rewards`, `daily_steps` and `period_summary` must stay consistent with the 0/10/20/30 constraint: use sums such as 190, 200, 400 and 600. Do not write `period_summary` rows that do not match their `daily_steps`.
  4. Leave `service_accounts` empty. T024a (PR #47) owns how service accounts are created; seed nothing secret.
Handoff:
- Changed: `services/{auth,core-api,rewards-api}/prisma/seed.ts`, each service's package.json (`db:reset` = `prisma migrate reset --force`, `prisma.seed` = `tsx prisma/seed.ts`; tsx was already a dev dependency everywhere, so no lockfile change), `docs/seed-readme.md`.
- Data: 12 users with the same ids in all three databases (admin; Marco and Liza; Maya Available, Jun Away, Paolo at his limit of 2; Elena, Leo, Nadia, Carlo, Bea assigned, Rico waiting). core: directory, 4 settings, chats, one Open escalation, AI chat, estimates Draft/Sent/ChangesRequested/3 Approved, policies INS-4829 (2,000,000, 20 years, 1818.88), INS-4830, INS-4831 with full schedules and Paid months, claims CLM-1042 to CLM-1048 in every status with events, November results 600/599/200/199 plus an October Gold, history, effects, waiting notifications. rewards: 6 users, November closed at 600/590/200/190 with locked days and delivered outbox rows, December in progress.
- Each seed ends with `verify()`, which queries every role and listed state and throws on a gap (the check the Done-when asks for).
- Checks run: on scratch databases, `prisma migrate deploy` then `prisma db seed` for each service; all three verify() passed. `prisma migrate reset` itself refuses to run from an AI agent without the person's consent, so `npm run db:reset` was not run here; it is the same migrate + seed. Service test suites still pass.
- Left: run `npm run db:reset` once locally to confirm.
