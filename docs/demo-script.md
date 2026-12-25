# Demo Reset & Presenter Script (`T111`)

## 1. One-Command Reset
Run from the repository root (stop any running Node dev servers first on Windows so Prisma files are not locked):
```powershell
.\scripts\demo-reset.ps1
```
This starts Postgres via `docker compose up -d --wait postgres` (it waits until the database accepts connections) and runs `npm run db:reset` across `auth`, `core-api`, and `rewards-api` using the seed accounts in [seed-readme.md](seed-readme.md).

## 2. Start Services (separate terminals)
The services only read `.env` through `--env-file=.env`. Step 4 and a manager's Reassign client need the local service accounts: keep `CORE_SERVICE_SECRET` and `REWARDS_SERVICE_SECRET` in `services/auth/.env` equal to `SERVICE_CLIENT_SECRET` in `services/core-api/.env` and `services/rewards-api/.env` (all `change-me` in the examples), then reset.
1. `cd services/auth; npx tsx --env-file=.env src/server.ts` (port `4001`)
2. `cd services/core-api; npx tsx --env-file=.env src/server.ts` (port `4002`)
3. `cd services/rewards-api; npx tsx --env-file=.env src/server.ts` (port `4003`)
4. `cd apps/web; npm run dev` (port `5173`)

## 3. End-to-End Demo Script
1. **Client Sign-in & Chat (Web + Mobile)**:
   - Sign in as a seeded Client (e.g., Elena Rostova).
   - Open **Chat**, send a message, and see it arrive in the Agent's desk in real time.
   - Click **Attach** and send a JPEG, PNG or PDF (up to 5 MB). The agent sees the file in the same chat and can open it.
2. **AI Assistant & Handoff**:
   - Open `/client/assistant`, ask *"What is a beneficiary?"*, then click **Talk to my agent** and show the single summary message in the Agent chat.
3. **Estimate → Policy**:
   - Open **Estimate**, adjust age/coverage/term (live premium updates with zero network calls and no discount line), and click **Send to agent**.
   - Sign in as the Client's Agent, open **Estimates**, and click **Approve** to generate the active policy and 12-month payment schedule.
4. **Rewards App (SSO & Extension)**:
   - Open **Autonomy Rewards**, sign in via SSO (or seeded client), record steps or tap **Generate sample steps (Demo)** on Home to reach Silver/Gold, then on **Status** tap **Close period now (Demo)** so the sync chip turns **Synced** at once. Without the button, results are sent when the level changes and when each day closes.
   - Return to the Client's **Policy** screen and show the extended effective due date (`"Based on your Rewards activity"`).
     Each premium uses the level that applied on its due date. With the seed data, Elena's December premium shows +21 days (November closed at Platinum), and the level reached today shows on the January premium (Gold: Jan 1 becomes Jan 15). Point at January to show the new level.
5. **Claims**:
   - Client files a claim on `/client/claims`: policy, details, an optional document (name and size only), **Save draft**, then **Review claim** and **Submit claim**. Pick an event date that is not in the future and not before the policy started (Elena's policy started Nov 1, 2026), and an amount up to the coverage, with at most 2 decimals. If the connection drops while submitting on the phone, the form opens again with what was typed.
   - Agent reviews on `/agent/claims` (note: zero reward fields or payout date shown to the agent) and approves it.
   - Client sees the computed `payoutDueDate` on their claim details.
6. **Manager & Admin**:
   - Agent escalates a chat; the client sees "A manager has been added to this chat" (the reason stays between agent and manager). Manager views `/manager`, resolves or reassigns the client within the team.
   - Admin opens `/admin`, creates a new Agent account (temporary password shown once), and updates `standardProcessingDays`.
   - Saving an agent's client limit, or moving a client, re-runs assignment, so Rico (waiting) gets an agent. Reset the demo data afterwards if Rico should still be waiting.

## 4. Smoke Test Before the Talk (T110)
With the four services from section 2 running on freshly reset data, run the browser smoke flows for every role from `apps/web`:
```powershell
$env:E2E_STACK='1'; npx playwright test demo-stack; $env:E2E_STACK=$null
```
It signs in as each role, sends a chat message that reaches the agent live, sends an estimate that the agent approves into a policy, files a claim that the agent approves, opens the manager's Escalations and Reports, has the Admin create a staff account, and checks that every page fits a 360 px phone screen. These flows change the demo data (a new estimate, policy, claim, chat message and a `smoke.manager.*` account), so run the one-command reset again before presenting. Without `E2E_STACK=1` the spec is skipped, so the usual `npx playwright test` is unaffected.
