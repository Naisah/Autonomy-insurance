# Autonomy Insurance

Life insurance communication system: Chat with Agent, policy estimates, claims, AI chatbot, and a separate Rewards app. Web (React) and mobile (Flutter) share one account.

Built spec-first. Start with:
- specs/00-constitution.md: decisions, stack, schedule
- specs/README.md: index and status of every spec
- AGENTS.md: rules for coding agents
- HANDOFF.md: what is built so far and how to run it
- docs/hosting-guide.md: how to put the demo online
- design/README.md: Stitch screens and design tokens

## Quick start

You need Node 22 or newer and Docker Desktop (running). For the phone apps you also need Flutter and an Android emulator. In PowerShell, from the repo root:

```powershell
npm ci
copy services\auth\.env.example services\auth\.env
copy services\core-api\.env.example services\core-api\.env
copy services\rewards-api\.env.example services\rewards-api\.env
.\scripts\demo-reset.ps1
```

`demo-reset.ps1` starts Postgres in Docker, then creates and seeds the three demo databases. If a seed step fails with `Cannot read properties of undefined (reading 'bind')`, run `npx prisma generate` in `services\auth`, `services\core-api` and `services\rewards-api`, then run the script again.

Start the three services and the web app, each in its own terminal:

```powershell
cd services\auth;        npx tsx --env-file=.env src/server.ts   # port 4001
cd services\core-api;    npx tsx --env-file=.env src/server.ts   # port 4002
cd services\rewards-api; npx tsx --env-file=.env src/server.ts   # port 4003
cd apps\web;             npm run dev                             # http://localhost:5173
```

Open http://localhost:5173 and sign in as `elena.rostova@example.com` (client), `maya.santos@example.com` (agent), `marco.villanueva@example.com` (manager) or `admin@example.com` (admin). Every demo account uses the password `Autonomy2026`.

Phone apps, with the emulator open: `cd apps\mobile; flutter run`, and `cd apps\rewards; flutter run`. HANDOFF.md has the tests, the full list of logins and known issues.

Course: ITS120P.
