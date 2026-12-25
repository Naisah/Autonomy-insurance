# Demo seed data (T013)

Sample data only. Every person, policy, claim and step count here is made up. Payments, payouts and rewards are simulated.

## Reset everything

1. Start Postgres: `docker compose up -d postgres` (creates `autonomy_auth`, `autonomy_core`, `autonomy_rewards`).
2. In each service, copy `.env.example` to `.env` (the default `DATABASE_URL` points at those databases).
3. From the repository root: `npm run db:reset`.

`db:reset` runs `prisma migrate reset --force` in services/auth, services/core-api and services/rewards-api: it **drops all data in that service's database**, applies the migrations and runs `prisma/seed.ts`. Use it on local demo databases only, never on a shared or hosted one. Each seed checks its own result at the end and fails loudly if a role or state is missing.

To run one service only: `npm run db:reset --workspace services/auth` (or `services/core-api`, `services/rewards-api`).

## Demo logins

Every demo account uses the password **`Autonomy2026`** (override with `SEED_DEMO_PASSWORD` before seeding). Staff accounts do not need a password change.

| Role | Name | Email | Notes |
|---|---|---|---|
| Admin | Ada Ramos | admin@example.com | |
| Manager | Marco Villanueva | marco.villanueva@example.com | Team: Maya Santos, Jun Navarro. Has the Open escalation |
| Manager | Liza Cruz | liza.cruz@example.com | Team: Paolo Reyes |
| Agent | Maya Santos | maya.santos@example.com | Available, limit 10, clients Elena, Leo, Nadia |
| Agent | Jun Navarro | jun.navarro@example.com | Away, no clients |
| Agent | Paolo Reyes | paolo.reyes@example.com | At his limit (2 of 2): Carlo, Bea |
| Client | Elena Rostova | elena.rostova@example.com | Policy INS-4829 (20-Year Term Life, 2,000,000, 1,818.88 a month), claim CLM-1042 Under review, Platinum in November |
| Client | Leo Mendoza | leo.mendoza@example.com | Policy INS-4830, Gold (599 points), chat escalated to Marco |
| Client | Nadia Chen | nadia.chen@example.com | Sent estimate, Silver (200 points) |
| Client | Carlo Diaz | carlo.diaz@example.com | Policy INS-4831, claim Needs info, Bronze (199 points) |
| Client | Bea Lim | bea.lim@example.com | Estimate with changes requested |
| Client | Rico Tan | rico.tan@example.com | Waiting for an agent (Admin and managers have a notification) |

## What else is in the data

- Estimates: one Draft, one Sent, one Changes requested, three Approved (each became a policy).
- Policies INS-4829, INS-4830, INS-4831 with their full monthly schedules; months before December 2026 are Paid.
- Claims in every status: CLM-1042 Under review, a Draft with no number yet (numbers come at submit), CLM-1044 Submitted, CLM-1045 Needs info, CLM-1046 Approved, CLM-1047 Paid, CLM-1048 Rejected, each with its status trail.
- Rewards for November 2026 in core-api: Platinum 600, Gold 599, Silver 200, Bronze 199 (the edge values), plus an October Gold for Elena, with status history and effects. In rewards-api the November totals are 600, 590, 200 and 190, because a month's total must equal its daily points; December 1 to 16 is in progress for Elena and Nadia.
- User ids are the same in all three databases (`00000000-0000-4000-a000-...`).
- Service accounts `core-api` (audience rewards-api, scope `rewards:close-period`), `core-api-auth` (audience auth, scope `users:reassign`, for a manager reassigning a client) and `rewards-api` (audience core-api, scopes `reward:write`, `reward:read-effects`) are created from `CORE_SERVICE_SECRET` and `REWARDS_SERVICE_SECRET` in `services/auth/.env`. No secret is in git; with a variable unset, that account is skipped. The Admin's Close period now button, a manager's Reassign client and Rewards sync need them.
