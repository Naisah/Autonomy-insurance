# T013 Seed scripts and docs/seed-readme.md
Status: In review (PR #57, built by Claude Dec 17, 2026; commits missed the PR #56 merge). Needs a human merge (touches services/*/prisma and apps/mobile).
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
- [ ] `npm run db:reset` rebuilds all three databases from empty.
- [ ] Every role and every listed state exists after reset (a check script or test queries them).
- [ ] `docs/seed-readme.md` lists every demo login.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
- Answered Dec 5, 2026 (from draft PR #42):
  1. Yes. T013 may add `"db:reset"` and `"prisma": { "seed": "tsx prisma/seed.ts" }` to each service's package.json. `db:reset` runs `prisma migrate reset --force` with that service's `DATABASE_URL` from its own `.env` (implementation plan section 8). Change nothing else in those files.
  2. Yes. The task-file exception is added under Do not touch.
  3. Seed 199 (Bronze) and 599 (Gold) only in `autonomy_core` (`reward_results` and `reward_status_history`), because they are the edge values the main system reacts to. In `autonomy_rewards`, `daily_steps` and `period_summary` must stay consistent with the 0/10/20/30 constraint: use sums such as 190, 200, 400 and 600. Do not write `period_summary` rows that do not match their `daily_steps`.
  4. Leave `service_accounts` empty. T024a (PR #47) owns how service accounts are created; seed nothing secret.
Handoff: (agent fills in: what changed, how to run checks, what is left)
