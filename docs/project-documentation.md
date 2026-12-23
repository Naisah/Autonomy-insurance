# Project documentation (T113)

Autonomy Insurance is a term life insurance system for a course project (ITS120P). Clients estimate a premium, chat with their agent and an AI assistant, hold a policy and file claims; agents, managers and an admin run the work behind it. A separate Rewards app turns daily steps into a monthly level that extends the client's premium due date and speeds up claim payouts.

This page collects what the course guide asks for in one place. The detailed specs stay the source of truth and are linked from each section.

## 1. Architecture summary

Three tiers: three front ends, a REST back end of three services, and three Postgres databases (one Postgres server for the demo). Full diagram and rules: [specs/03-architecture.md](../specs/03-architecture.md).

```mermaid
flowchart LR
  W[Web app, React + Vite] -->|login, refresh| A[auth]
  M[Mobile app, Flutter] -->|login, refresh, SSO| A
  R[Rewards app, Flutter] -->|SSO token exchange| A
  W -->|REST + Socket.IO| C[core-api]
  M -->|REST + Socket.IO| C
  R -->|REST| RW[rewards-api]
  RW -->|reward results, service token| C
  C -->|reassign a client, service token| A
  C --> AI[(Gemini, or the FAQ provider)]
  A --- DA[(autonomy_auth)]
  C --- DC[(autonomy_core)]
  RW --- DR[(autonomy_rewards)]
```

| Part | Folder | Port | Owns |
|---|---|---|---|
| auth | `services/auth` | 4001 | Users, roles, who reports to whom, passwords (argon2id), sessions and refresh tokens, SSO codes for the Rewards app, service accounts, automatic client-to-agent assignment |
| core-api | `services/core-api` | 4002 | Chat and escalations, AI assistant, estimates, policies and payment schedules, claims, reward results and effects, notifications, settings, dashboards, a read-only copy of the user directory |
| rewards-api | `services/rewards-api` | 4003 | Daily steps and points, the monthly summary and level, an outbox that sends results to core-api |
| Web app | `apps/web` | 5173 | All four roles: Client, Agent, Manager, Admin |
| Mobile app | `apps/mobile` | | Client and Agent |
| Rewards app | `apps/rewards` | | Clients only, signs in through the main app (SSO with PKCE) |
| Shared contract | `packages/contracts` | | `openapi.yaml`, the premium formula and its test vectors, generated TypeScript types |
| Shared Dart | `packages/dart_shared` | | Generated API client, theme tokens, the premium formula in Dart |

Rules that shape the design:
- **One writer per fact.** auth alone changes who reports to whom; core-api asks auth through `PUT /internal/users/{id}/reports-to`. rewards-api alone computes levels; core-api only stores the results it receives.
- **Short access tokens, rotating refresh tokens.** Access tokens are RS256 JWTs that core-api and rewards-api check against auth's public keys (`/.well-known/jwks.json`). Services call each other with service tokens, never user tokens.
- **Access is checked on the server for every route**, from the `x-roles` list in the contract. Admins never see chat content; reports show counts only. Agents never see reward details or payout dates.
- **The server is the authority for money.** The premium is computed in integer centavos with the same formula in TypeScript and Dart, checked against shared test vectors. New estimates use the rate the Admin last saved; saved estimates keep theirs.

Data model and ERD: [specs/04-data-model.md](../specs/04-data-model.md). SSO flow: [specs/03-architecture.md section 9.1](../specs/03-architecture.md).

## 2. API list

87 operations, from [packages/contracts/openapi.yaml](../packages/contracts/openapi.yaml) (the full request and response shapes are there; `npm run contract:check` lints it). "Who" is the roles allowed to call it; "service" means a service token, not a user.

### System
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/health` | all three | public | Service health |

### Auth
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| POST | `/auth/register` | auth | public | Register a client account |
| POST | `/auth/login` | auth | public | Sign in with email and password |
| POST | `/auth/refresh` | auth | public | Rotate the refresh token and get a new access token |
| POST | `/auth/logout` | auth | Client, Agent, Manager, Admin | Sign out of this session (also ends its Rewards SSO sessions) |
| POST | `/auth/logout-all` | auth | Client, Agent, Manager, Admin | Sign out of all devices |
| GET | `/auth/me` | auth | Client, Agent, Manager, Admin | The signed-in user |
| POST | `/auth/change-password` | auth | Client, Agent, Manager, Admin | Change own password (also clears must-change-password) |
| POST | `/auth/forgot-password` | auth | public | Request a password reset (Could, decision D3; not built unless approved) |

### Accounts
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/users` | auth | Admin, Manager | List accounts (Admin all; Manager own team only) |
| POST | `/users` | auth | Admin | Create a staff account (Manager or Agent; Admin only) |
| GET | `/users/{id}` | auth | Admin, Manager | Get one account |
| PATCH | `/users/{id}` | auth | Admin, Manager | Update an account |
| PUT | `/me/availability` | auth | Agent | Set own availability (Agent) |

### SSO
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| POST | `/sso/authorize` | auth | Client | Get a one-time code for the Rewards app (main mobile app, Client only) |
| POST | `/sso/token` | auth | public | Exchange the code and PKCE verifier for Rewards tokens |
| POST | `/service/token` | auth | public | Get a service key (client credentials) |
| GET | `/.well-known/jwks.json` | auth | public | Public keys for verifying tokens |

### Internal
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| PUT | `/internal/users/{id}/reports-to` | auth | service | Reassign a client to another agent (called by core-api for a manager) |
| POST | `/internal/directory-events` | core-api | service | Directory events from auth (user changes, availability, waiting clients) |
| GET | `/internal/clients/{id}/reward-effects` | core-api | service | A client's level and effect text, for the Rewards app status screen (rewards-api) |
| POST | `/internal/rewards/close-period` | rewards-api | service | Close the current period for every client (service key, Demo only) |

### Dashboard
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/dashboard` | core-api | Client, Agent, Manager, Admin | Dashboard for the signed-in role |
| GET | `/manager/team` | core-api | Manager | Own team's agents with counts, availability and limits (no chat content, no reward data) |

### Chat
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/conversations` | core-api | Client, Agent, Manager | Conversations visible to me |
| GET | `/conversations/{id}` | core-api | Client, Agent, Manager | One conversation |
| GET | `/conversations/{id}/messages` | core-api | Client, Agent, Manager | Message history, newest first, 30 per page |
| POST | `/conversations/{id}/messages` | core-api | Client, Agent, Manager | Send a message (REST fallback for the socket event) |
| POST | `/conversations/{id}/attachments` | core-api | Client, Agent | Send one file in the chat, with an optional caption |
| GET | `/attachments/{id}/content` | core-api | Client, Agent, Manager | Download or preview a chat file |
| POST | `/conversations/{id}/read` | core-api | Client, Agent, Manager | Mark messages read up to a message |

### Escalations
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| POST | `/conversations/{id}/escalate` | core-api | Agent | Escalate a chat to my manager (Agent) |
| GET | `/escalations` | core-api | Manager | Escalations from my team (Manager) |
| POST | `/escalations/{id}/resolve` | core-api | Manager | Resolve an escalation (manager access to the chat ends) |
| POST | `/clients/{id}/reassign` | core-api | Manager | Reassign a client to another agent in my team (Manager) |

### AI
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/ai/conversation` | core-api | Client | My AI chat (private to me) |
| POST | `/ai/conversation/messages` | core-api | Client | Ask the AI assistant |
| DELETE | `/ai/conversation/messages` | core-api | Client | Clear my AI chat |
| POST | `/ai/conversation/handoff` | core-api | Client | Talk to my agent (posts a summary into the agent chat) |

### Estimates
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/estimates` | core-api | Client | My estimates |
| POST | `/estimates` | core-api | Client | Save a new estimate (Draft) |
| POST | `/estimates/preview` | core-api | Client | Compute a premium without saving (the server formula) |
| GET | `/estimates/{id}` | core-api | Client | One of my estimates |
| PATCH | `/estimates/{id}` | core-api | Client | Edit an estimate (Draft or ChangesRequested only) |
| POST | `/estimates/{id}/duplicate` | core-api | Client | Copy an estimate into a new Draft |
| POST | `/estimates/{id}/send` | core-api | Client | Send an estimate to my agent for review |
| GET | `/agent/estimates` | core-api | Agent | Estimates from my clients (default Sent, for review) |
| GET | `/agent/estimates/{id}` | core-api | Agent | One estimate from my client |
| POST | `/agent/estimates/{id}/approve` | core-api | Agent | Approve an estimate; creates the policy and its full schedule |
| POST | `/agent/estimates/{id}/request-changes` | core-api | Agent | Send an estimate back to the client with a note |

### Policies
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/policies` | core-api | Client | My policies |
| GET | `/policies/{id}` | core-api | Client | One of my policies |
| GET | `/policies/{id}/schedule` | core-api | Client | Payment schedule with effective due dates (client view, includes reward extension) |
| POST | `/policies/{id}/schedule/{itemId}/pay` | core-api | Client | Mark a premium as paid (simulated) |
| GET | `/agent/clients/{id}/policies` | core-api | Agent | Policies of one of my clients (no reward fields, original due dates only) |

### Claims
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/claims` | core-api | Client | My claims, with counts per status |
| POST | `/claims` | core-api | Client | Start a claim (Draft, private to me) |
| GET | `/claims/{id}` | core-api | Client | One of my claims with its timeline |
| PATCH | `/claims/{id}` | core-api | Client | Edit a Draft claim |
| POST | `/claims/{id}/documents` | core-api | Client | Attach a document (name and size only in the demo, decision M4) |
| POST | `/claims/{id}/submit` | core-api | Client | Submit a Draft claim (gets its CLM number) |
| POST | `/claims/{id}/reply` | core-api | Client | Answer a "Needs info" request (moves the claim back to UnderReview) |
| GET | `/agent/claims` | core-api | Agent | Claims from my clients (submitted or later; no payout date, no reward data) |
| GET | `/agent/claims/{id}` | core-api | Agent | One claim from my client |
| POST | `/agent/claims/{id}/decision` | core-api | Agent | Move a claim (StartReview, Approve, RequestInfo, Reject, MarkPaid) |

### Settings
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/settings/estimate-rate` | core-api | Client, Agent, Manager, Admin | Current estimate rate (clients use it for the live premium) |
| PUT | `/settings/estimate-rate` | core-api | Admin | Change the rate (creates a new formula version; old estimates keep theirs) |
| GET | `/settings/reward-rules` | core-api | Admin | Reward rules (point bands, levels, extension and delay days, Apply reward effects) |
| PUT | `/settings/reward-rules` | core-api | Admin | Change the reward rules |
| GET | `/settings/claims-processing` | core-api | Admin | Standard claim processing days |
| PUT | `/settings/claims-processing` | core-api | Admin | Change standard claim processing days |
| GET | `/settings/assignment` | core-api | Admin | Default maximum clients per agent |
| PUT | `/settings/assignment` | core-api | Admin | Change the default maximum clients per agent |
| GET | `/me/preferences` | core-api | Client, Agent, Manager, Admin | My notification preferences |
| PUT | `/me/preferences` | core-api | Client, Agent, Manager, Admin | Save my notification preferences |

### Notifications
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/notifications` | core-api | Admin, Manager, Agent | My in-app notifications (for example "A client is waiting for an agent") |
| POST | `/notifications/{id}/read` | core-api | Admin, Manager, Agent | Mark a notification read |

### RewardEffects
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| POST | `/api/rewards/results` | core-api | service | Receive a monthly reward result from rewards-api (service key only) |
| POST | `/admin/rewards/close-period` | core-api | Admin | Close the current Rewards period for every client now (Demo only) |
| GET | `/me/reward-effects` | core-api | Client | My current level and its effects (client only) |

### Rewards
| Method | Path | Service | Who | What |
|---|---|---|---|---|
| GET | `/rewards/today` | rewards-api | Client | Today's steps and points |
| GET | `/rewards/steps` | rewards-api | Client | Step days in a range (weekly bars) |
| PUT | `/rewards/steps/{day}` | rewards-api | Client | Record the step count for a day (from the phone sensor) |
| GET | `/rewards/summary` | rewards-api | Client | This month's points, level and points to the next level |
| GET | `/rewards/effect` | rewards-api | Client | The effect of my level in plain words (read from core-api) |
| POST | `/rewards/demo/sample-steps` | rewards-api | Client | Fill this month's past days with sample steps (Demo only) |
| POST | `/rewards/demo/close-period` | rewards-api | Client | Close my current period now and send the result (Demo only) |

## 3. How to run

You need Node 22 or newer and Docker Desktop. For the phone apps you also need Flutter and an Android emulator.

First time, from the repository root in PowerShell:
```powershell
npm ci
copy services\auth\.env.example services\auth\.env
copy services\core-api\.env.example services\core-api\.env
copy services\rewards-api\.env.example services\rewards-api\.env
.\scripts\demo-reset.ps1
```
`demo-reset.ps1` starts Postgres in Docker and wipes and reseeds all three databases. Stop the dev servers first: on Windows a running server locks Prisma's files. Keep `CORE_SERVICE_SECRET` and `REWARDS_SERVICE_SECRET` in `services/auth/.env` equal to `SERVICE_CLIENT_SECRET` in the other two `.env` files, so the services can call each other.

Then one terminal each:
```powershell
cd services\auth;        npx tsx --env-file=.env src/server.ts   # 4001
cd services\core-api;    npx tsx --env-file=.env src/server.ts   # 4002
cd services\rewards-api; npx tsx --env-file=.env src/server.ts   # 4003
cd apps\web;             npm run dev                             # http://localhost:5173
cd apps\mobile;          flutter run                             # emulator reaches the laptop at 10.0.2.2
cd apps\rewards;         flutter run
```

Every demo account uses the password `Autonomy2026`: `elena.rostova@example.com` (client), `rico.tan@example.com` (client waiting for an agent), `maya.santos@example.com` (agent), `marco.villanueva@example.com` (manager), `admin@example.com` (admin). The full list is in [seed-readme.md](seed-readme.md). Without `GEMINI_API_KEY`, the AI assistant answers from the FAQ files in `services/core-api/knowledge/`.

The presenter walkthrough is [demo-script.md](demo-script.md).

## 4. Tests

| What | Command | Notes |
|---|---|---|
| All Node suites | `npm test` | Postgres must be running. Run the auth suite with the dev servers stopped. |
| API contract | `npm run contract:check` | |
| Web unit tests | `cd apps\web; npx vitest run` | |
| Browser tests | `cd apps\web; npx playwright test` | Stop core-api on 4002 first: the live chat test starts its own. |
| Browser smoke flows for every role | `$env:E2E_STACK='1'; npx playwright test demo-stack` | Against the running demo stack; changes demo data, so reset afterwards. |
| Phone apps | `flutter test` in `apps\mobile`, `apps\rewards`, `packages\dart_shared` | |

Test and bug history: [bug-log.md](bug-log.md). Security review: [security-review.md](security-review.md). UI/UX review: [ux-review.md](ux-review.md).

## 5. AI use disclosure

AI tools wrote most of the code and documents, under the team's specs and review. Every piece of AI work has a row in [ai-use-log.md](ai-use-log.md) (what was asked, what came out, and who checked it) and in [agent-log.md](agent-log.md) (which agent, how many fix rounds, and what went wrong). As of Dec 23, 2026 the AI use log has 38 dated entries: 32 by Claude and 6 by Antigravity.

| Tool | Used for |
|---|---|
| Claude (Claude Code) | Specs and the API contract, most service and web code, the Flutter apps, tests, bug fixes found by running the demo, the staff screens, and this documentation |
| Antigravity | The AI assistant tabs, Phase 6 Rewards, Phase 7 claims, manager and admin, Phase 8 hardening and the demo script, and audit fixes |
| Gemini (at run time) | The client AI assistant, when a key is set. It answers general questions only and hands off to the agent. |

What people still have to check:
- The 15 FAQ files in `services/core-api/knowledge/` were drafted by AI. A person must confirm none of them gives legal or financial advice and note it in the AI use log.
- The "checked by" column in the AI use log still says `(pending)` for many rows. Each needs the name of the teammate who reviewed that work.

## 6. Limits and simplifications

- Premiums, reward levels and payout delays use the simplified rules in [specs/02-product-spec.md section 6](../specs/02-product-spec.md), not real actuarial logic. Payments and step counts are simulated and labelled as such.
- Chat attachments (story B5, task T033b) are not built yet.
- Hosting (T115, T116) and signed release APKs (T117) are not done. The demo runs on one laptop.
