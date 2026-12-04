# T013 Seed scripts and docs/seed-readme.md
Status: Blocked (Seedling, Dec 4, 2026). Waiting on Atlas to answer Questions below and clarify Owns / Do not touch.
Phase: 1
Tier: T3          Agent: Seedling
Stories: X6             Needs: T010, T011, T012
Branch: agent/T013-seed-data
Specs to read: 04 section 6; 02 section 6
Owns:
- `services/*/prisma/seed.ts`
- `docs/seed-readme.md`
Do not touch: anything else, especially:
- schema.prisma and migrations
- services/*/src/**
- openapi.yaml, specs/**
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
Questions:
1. **`db:reset` wiring vs. `Owns` boundary**: Root `package.json` runs `npm run db:reset --workspaces --if-present`, and Done when requires "`npm run db:reset` rebuilds all three databases from empty." None of `services/{auth,core-api,rewards-api}/package.json` currently defines a `db:reset` script or `"prisma": { "seed": "tsx prisma/seed.ts" }`, so `npm run db:reset` is currently a no-op, and `services/*/package.json` is outside T013's `Owns` list. May T013's `Owns` include adding `"db:reset"` and `"prisma.seed"` to `services/{auth,core-api,rewards-api}/package.json` (or will another task wire them)? Please also confirm that `db:reset` should run `prisma migrate reset --force` using each service's `.env` / `DATABASE_URL` (per `docs/implementation-plan.md` section 8).
2. **Task-file edit exception**: `Do not touch` currently lists `openapi.yaml, specs/**` without `(except this task file's Status, Done when, Questions and Handoff)`. Please add that exception (as Lens required on PR #31 and PR #33).
3. **Reward edge cases `199/200` and `599/600` vs. `daily_steps` constraint**: In `autonomy_rewards`, `daily_steps_points_check` constrains `daily_steps.points` to `0, 10, 20, 30`, so monthly sums of `daily_steps.points` are always multiples of 10 and cannot equal `199` or `599`. Should `199` (Bronze) and `599` (Gold) be seeded only in `autonomy_core` (`reward_results` and `reward_status_history`), while `autonomy_rewards` `daily_steps` and `period_summary` use sums of `{0, 10, 20, 30}` (e.g. 190, 200, 400, 600), or should `autonomy_rewards.period_summary` also seed `199`/`599` rows not summed from `daily_steps`?
4. **Service accounts in `autonomy_auth`**: Spec 04 section 6 does not mention `service_accounts`. Should `services/auth/prisma/seed.ts` leave `service_accounts` empty (for T024a) or seed placeholder service accounts?
Handoff: Blocked before writing seed code. Only updated Status and Questions in `specs/tasks/T013-seed-data.md` and opened a draft PR for Atlas.
