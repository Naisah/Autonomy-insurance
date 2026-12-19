# T012 rewards-api Prisma schema and first migration
Status: Done. Merged to main (PR #33, Atlas) Dec 4, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 1
Tier: T2          Agent: Atlas
Stories: G2 to G4             Needs: T005
Branch: agent/T012-rewards-api-schema
Specs to read: 04 sections 1, 4, 5, 7; decisions M1 to M8
Owns:
- `services/rewards-api/prisma/schema.prisma`
- `services/rewards-api/prisma/migrations/**`
Do not touch: anything else, especially:
- `services/rewards-api/prisma/seed.ts` (T013)
- `services/rewards-api/src/**`
- other services
- openapi.yaml, specs/** (exception: this task file's own Status, Done when, Questions and Handoff fields, per AGENTS.md rule 8)
Steps:
1. Write the tables from spec 04 section 4: rewards_users, daily_steps, period_summary, outbox.
2. Add the constraints from spec 04 section 5 (checks, unique and partial indexes).
3. Timestamps stored in UTC; business dates as date columns (Q6, Asia/Manila).
4. Create the first migration with `prisma migrate dev`.
5. If spec 04 and this task disagree, stop and write a Question (spec 04 wins).
Done when:
- [ ] `prisma migrate dev` succeeds on an empty `autonomy_rewards`.
- [ ] daily_steps unique on (user, day).
- [ ] Every constraint in spec 04 section 5 for the rewards database exists.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- What changed: `services/rewards-api/prisma/schema.prisma` (rewards_users, daily_steps, period_summary, outbox, enums StepSource and RewardStatus) and migration `20261129000000_init` (generated SQL plus hand-written constraints). No other files, no new dependencies.
- Constraints in the SQL: daily_steps unique (user_id, day), steps 0 to 100,000, points in 0/10/20/30, trigger rejecting any update on a locked row; period_summary unique (user_id, period), period matches YYYY-MM, total_points >= 0, level matches points (0-199 Bronze, 200-399 Silver, 400-599 Gold, 600+ Platinum); outbox one row per summary, attempts >= 0, partial index on next_attempt_at where delivered_at is null.
- How I checked: `DATABASE_URL=postgresql://x@localhost/x npx prisma validate` passes. Docker was off, so I could NOT run `prisma migrate dev`. I ran the whole migration.sql on PGlite (throwaway, not committed): 15 insert/update cases behaved as expected (199/200 and 599/600 edges, duplicate day and period, locked update, bad period, negative attempts).
- Left: reviewer runs `docker compose up -d`, then `cd services/rewards-api && npx prisma migrate dev` on an empty `autonomy_rewards` to tick the first Done when box. Scribe please log in docs/agent-log.md and docs/ai-use-log.md (outside Owns). Spec 04 section 5 lists no rewards-database rule beyond these; the locked-row trigger and level check are from section 4 and the "level matches points" rule.
