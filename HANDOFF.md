# Handoff for Naisah: Phases 1 to 8

Written Dec 21, 2026. This is what the team built, where it lives, and how to get it running on your laptop. Deadline: Jan 4, 2027.

## Where things stand

All eight build phases are merged into `main` on GitHub. The project is now in the testing stage. Everything you need is on `main`, so a normal `git pull` gets it (steps below).

Commits and pull requests made on Dwyane's laptop show on GitHub under `dwyytjhung`, because that laptop uses Dwyane's git identity. That includes work Claude and Antigravity did there.

## What was built, phase by phase

| Phase | What you can try | Pull requests |
|---|---|---|
| 1. Foundation | Postgres in Docker with three databases, three Node services (auth, core-api, rewards-api), the OpenAPI contract with a mock server, empty web and Flutter apps in the Stitch style, premium and reward test vectors | Bot PRs up to #44 |
| 2. Accounts and sign-in | Register and log in on web and mobile, lockout after 5 tries, token refresh, role-based navigation and 403 page, new clients get the agent with the fewest clients or wait in the queue, seed data | #56, #57 |
| 3. Chat and dashboards | Live chat between client and agent on web and mobile (Socket.IO), unread counts, waiting banner, dashboards for every role | #58, #60 |
| 4. Estimates and policies | Client builds an estimate with a live premium, agent approves or requests changes, approval creates a policy with its monthly schedule, Overdue chip, demo payment | #62 |
| 5. AI chatbot | AI tab on web and mobile, answers from 15 FAQ files, refuses legal or financial advice, 20 messages an hour, "Talk to my agent" posts a summary into the agent chat | #64, #66 |
| 6. Rewards app | Separate Flutter Rewards app, SSO sign-in from the main app (PKCE), steps to points to Bronze/Silver/Gold/Platinum, closing a period extends policy due dates and delays payouts | #67 |
| 7. Claims, manager and admin | Claims end to end, agent decisions on web, payout date shown to the client only, manager escalations and reassign, admin console (accounts, limits, reward rules), biometric unlock on mobile | #68 |
| 8. Hardening and demo | Security review, UI/UX checklist, one-command demo reset, Playwright smoke test per role | #69 |
| Bug fixes | The three bugs from the Dec 19 QA run, core-api now defaults to port 4002, floating UI wiring | #70 |

Useful documents in the repo:
- `docs/demo-script.md`: the demo, step by step
- `docs/seed-readme.md`: demo logins and what the sample data contains
- `docs/security-review.md` and `docs/ux-review.md`: Phase 8 results
- `docs/bug-log.md` and `docs/qa/`: test runs and bugs found
- `docs/build-phases.md`: what each phase was meant to deliver
- `specs/`: the product spec, architecture, data model, API contract and task files

## Still open

- **Testing.** One command runs every suite: `npm test` at the root (PR #71). Docker must be running. As of Dec 25, 2026 (with the hands-on fixes and hosting preparation after PR #94): auth 132, core-api 191, rewards-api 20, web 127, mobile 106 and Rewards 24 tests pass, and the stack smoke test (`$env:E2E_STACK=1; npx playwright test demo-stack` in `apps/web`) passes 7/7. Phone changes are also checked by hand on the emulator, because some phone bugs passed every test.
- **Chat attachments (T033b).** Built and merged (PRs 76 to 79), on web and phone. PR #65 is the teammate's earlier attempt and is left alone.
- **FAQ review.** A person must read the 15 files in `services/core-api/knowledge/` and check none of them gives legal or financial advice, then note it in `docs/ai-use-log.md`.
- **Gemini key.** Without `GEMINI_API_KEY` in `services/core-api/.env`, the AI tab uses the fake provider, which answers straight from the FAQ files. That is fine for testing and the demo. Add a real key only if you want live Gemini answers.
- **Course paperwork.** Project documentation (T113) is written. The glossary, out-of-scope list and risk register are drafted (`docs/glossary.md`, `docs/out-of-scope-and-assumptions.md`, `docs/risk-register.md`) with the parts only the team can fill in marked. The final Scrum guide (T114) still needs the team's sprint records (see `docs/deliverables-map.md`).
- **Hosting.** Prepared but not deployed: staging and demo deploys (T115, T116) and signed APKs (T117). `docs/hosting-guide.md` compares the options, recommends the free Render, Neon and Supabase setup (`render.yaml` is ready) and lists the steps only a person can do. Running everything on one laptop works for the demo in the meantime.

## How to pull everything

You already have the repo at `C:\Users\Naisah\Autonomy-insurance`. In PowerShell:

```powershell
cd C:\Users\Naisah\Autonomy-insurance
git status
```

If `git status` lists files you changed and want to keep, save them first with `git stash`. Then:

```powershell
git checkout main
git pull origin main
git log --oneline -1
```

The last line should show `Merge pull request #70` or something newer. If `git pull` complains about unrelated histories or many conflicts and you have nothing local to keep, a fresh clone is simplest:

```powershell
cd C:\Users\Naisah
git clone https://github.com/Naisah/Autonomy-insurance.git Autonomy-insurance-fresh
```

## First-time setup after pulling

You need Node 22 or newer, Docker Desktop (running), and for the mobile apps Flutter with an Android emulator.

```powershell
npm ci
copy services\auth\.env.example services\auth\.env
copy services\core-api\.env.example services\core-api\.env
copy services\rewards-api\.env.example services\rewards-api\.env
.\scripts\demo-reset.ps1
```

`demo-reset.ps1` starts Postgres in Docker, then wipes and reseeds the three demo databases. Run it again any time you want clean demo data. Stop the dev servers first, because on Windows a running server locks Prisma's files.

## Running it

Open four terminals from the repo root:

```powershell
cd services\auth;        npx tsx --env-file=.env src/server.ts   # port 4001
cd services\core-api;    npx tsx --env-file=.env src/server.ts   # port 4002
cd services\rewards-api; npx tsx --env-file=.env src/server.ts   # port 4003
cd apps\web;             npm run dev                             # http://localhost:5173
```

Use `--env-file=.env` as shown: the services do not read `.env` on their own.

Mobile apps (with the emulator open; they reach your laptop at `10.0.2.2`):

```powershell
cd apps\mobile;  flutter pub get; flutter run
cd apps\rewards; flutter pub get; flutter run
```

## Demo logins

Every account uses the password `Autonomy2026`.

| Role | Email |
|---|---|
| Client | elena.rostova@example.com |
| Client waiting for an agent | rico.tan@example.com |
| Agent | maya.santos@example.com |
| Manager | marco.villanueva@example.com |
| Admin | admin@example.com |

The full list is in `docs/seed-readme.md`.

## Running the tests

```powershell
npm test --workspaces --if-present     # all Node suites (Postgres must be running)
npm run contract:check                 # API contract lint and mock checks
cd apps\web; npm run test:e2e          # Playwright tests with mocked APIs; stop the demo core-api first
cd apps\mobile; flutter test
cd apps\rewards; flutter test
```

`npm test` from the repo root runs the same Node suites as the first line.

`npm run test:e2e` includes a live chat test that starts its own core-api on port 4002, with its own database. If the demo's core-api is running, that test is skipped with a note saying so. To check the running demo itself instead (services and web up, demo data loaded), run the stack smoke test:

```powershell
cd apps\web; $env:E2E_STACK='1'; npx playwright test demo-stack; $env:E2E_STACK=$null
```

It signs in as every role, runs the chat, estimate, claim and manager flows, and checks every page at 360 px. It adds a few demo records, so run `.\scripts\demo-reset.ps1` afterwards for clean data.

## Known issues

- On Windows, `prisma generate` and some tests fail with `EPERM` while a dev server is running. Stop the servers first.
- The Node suites that use Postgres fail if Docker is not running. Start it with `docker compose up -d postgres`.
