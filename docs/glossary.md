# Glossary

Course deliverable 6 (docs/deliverables-map.md). The terms come from the specs (specs/00 to 07) and the built apps. Each entry says what the word means in Autonomy Insurance, not in insurance in general.

> **For the team:** the project guide's own glossary (guide section 11) is not in the repository. Check this list against it and add any guide term that is missing. Those rows are marked "(guide)" below once added.

## People and roles

| Term | Meaning here |
|---|---|
| Client | A person who buys life insurance. Uses the web app, the main phone app and the Rewards app. Sees only their own chats, estimates, policies, claims and Rewards. |
| Agent | A human insurance agent. Chats with assigned clients, reviews estimates and claims. All agents have the same authority (no specialty). Never sees reward fields or a claim's payout date. |
| Manager | Leads a team of agents. Sees team workload and reports, changes an agent's client limit, sees a chat only while it is escalated, and reassigns clients within the team. |
| Admin | Runs the system: creates accounts, moves agents between managers, moves clients to any agent, edits rates and Rewards rules. Never sees chat content. |
| Role | One of Client, Agent, Manager, Admin. Every user has exactly one. |
| Reports to (`reports_to`) | The line above a user: a client reports to an agent, an agent to a manager, a manager to the Admin. A waiting client has none. |
| Team | A manager and the agents who report to them, plus those agents' clients. |
| Assigned agent | The agent a client reports to. Only that agent can read and write the client's chat. |

## Accounts and assignment

| Term | Meaning here |
|---|---|
| Assignment | Picking an agent for a client. At registration auth picks an Active, Available agent under their client limit with the fewest clients. |
| Availability | An agent's Available or Away switch. An Away agent gets no new clients but keeps existing ones. |
| Client limit (`max_clients`) | How many clients an agent may hold. Each agent can have their own number, or follow the default limit. |
| Default limit | The client limit for agents without their own number. Set by the Admin (seed: 10). |
| Waiting client / waiting queue | A client with no agent yet, because no agent qualified. Waiting clients are served oldest first when an agent frees up. A waiting client can use the chatbot but cannot message an agent or send an estimate. |
| Reassign | Move a client to another agent. The new agent sees the full chat history; the old agent loses access at once. |
| Deactivate | Turn off a staff account from the Admin's Accounts page. Its sessions end at once. |

## Chat

| Term | Meaning here |
|---|---|
| Conversation | The one chat thread between a client and their assigned agent. |
| Attachment | A file sent in chat: JPEG, PNG or PDF, up to 5 MB. Simulated documents only. |
| Escalation | An agent asks their manager for help with a chat. While it is Open, the manager can read that chat. Statuses: Open, Resolved. |
| AI assistant (chatbot) | A general-knowledge bot on the client's AI tab. It answers from about 20 FAQ entries, never sees the client's own data, and gives no legal or financial advice. English only. |
| "I don't know" answer | The bot's reply when the FAQ does not cover a question. Two in a row highlight "Talk to my agent". |
| Handoff | A short summary of the client's AI questions, posted into the agent chat when the client taps "Talk to my agent". The agent sees only the summary. |
| Canned fallback | Answers matched by keyword from the FAQ, used when the AI provider is down, so the demo keeps working. |
| Fake provider | The test AI provider. It answers straight from the FAQ files. Used in tests and whenever no Gemini key is set. |

## Estimates and policies

| Term | Meaning here |
|---|---|
| Estimate | A premium quote the client works out from age, coverage and term. Statuses: Draft, Sent, Changes requested, Approved. |
| Coverage | The amount the policy pays, ₱500,000 to ₱20,000,000. |
| Term | How long the policy lasts: 10, 20 or 30 years. |
| Premium | The monthly amount the client pays. Formula in spec 02: units × 0.70 × age factor × term factor, in whole centavos. |
| Formula version | The version of the premium formula saved with an estimate, so old estimates never change when the Admin changes rates. |
| Test vectors | Shared input and output pairs that prove web, phone and server compute the same premium. |
| Policy | Made when an agent approves an estimate. It starts on the 1st of the next month. Statuses: Active, Lapsed, Closed. Nothing in the app lapses or closes a policy by itself (lapse is not simulated); seed data can. |
| Start date | The first day the policy covers. Claims for events before it are refused (D-P1). |
| Premium schedule | The list of monthly payments, each Upcoming, Paid or Overdue. |
| Due date / effective due date | The date a premium is due, and that date plus any Rewards extension. Only the client sees the extension. |
| Overdue | A premium still Upcoming after its effective due date. There is no grace period. |
| Mark as paid | A demo button that records a payment. No real money moves. |

## Claims

| Term | Meaning here |
|---|---|
| Claim | A client's request for money on an Active policy. Types: Critical illness, Disability, Death. |
| Draft claim | A saved claim not yet sent. It has no claim number. |
| Claim number | CLM- plus a number, in order from CLM-1042, given when the claim is submitted. |
| Claim statuses | Submitted, Under review, Needs info, Approved, Paid, Rejected. |
| Needs info | The agent asked the client for more. The client replies with a note or documents, and the claim goes back to review. |
| Timeline | The claim's history: every change with who, when and note (`claim_events`, never edited). |
| Documents | File names and sizes kept with a claim. The file itself never leaves the device. |
| Approved amount | What the agent approves. It cannot be more than the amount requested. |
| Payout date | Approval date + standard processing days (default 7) + the Rewards payout delay. Client only. |

## Rewards

| Term | Meaning here |
|---|---|
| Rewards app | A separate phone app where the client's daily steps earn points. |
| Steps | The only Rewards input. From the phone sensor or sample data. |
| Daily points | 0, 10, 20 or 30 a day, from bands of 5,000, 8,000 and 12,000 steps. |
| Monthly points | The sum of daily points in a month. They reset each month. |
| Level (reward status) | Bronze (0 to 199), Silver (200 to 399), Gold (400 to 599), Platinum (600 and above), from monthly points. |
| Points to next level | How many more points the client needs this month to reach the next level. |
| Period | One calendar month of points. It closes at month end; the demo can close it early. |
| Close period now | A demo-only button that ends the month early, labeled as such. |
| Generate sample steps | A demo-only button that fills in sample step days. |
| Sample data mode | The Rewards app's offline mode, which uses sample steps instead of the sensor. |
| Reward result | The level and points that rewards-api sends to core-api, by service key, when a period closes or the level changes. |
| Extension days | Extra days to pay each premium: Silver +7, Gold +14, Platinum +21. |
| Payout delay | Extra days before an approved claim is paid: Silver +3, Gold +5, Platinum +7. Delay only, never a reduction. |
| Apply effects | The Admin's switch that turns the Rewards effects on or off. |
| Simulated | Shown on every screen with payments, payouts or Rewards effects. No real money, underwriting or claim judging. |

## Security and sign-in

| Term | Meaning here |
|---|---|
| auth | The service that owns accounts, passwords, tokens and assignment. The only service that sees passwords. |
| core-api | The main back end: chat, estimates, policies, claims, the AI assistant, dashboards and Rewards effects. |
| rewards-api | The Rewards back end: steps, points, levels and periods. |
| JWT / access token | A signed token (RS256) that proves who is calling. Tokens expire. |
| JWKS | auth's public keys, which core-api and rewards-api use to check tokens. |
| SSO | Single sign-on. The Rewards app signs in through the main app ("Sign in as [name]") and receives a token only, never the password. Signing out of the main app ends the Rewards session. |
| PKCE | The OAuth 2.0 check that keeps the SSO code safe between the two apps. |
| Service key (service account) | A client-credentials token one service uses to call another, for example rewards-api sending results to core-api. User tokens are refused there. |
| Scope | What a service key may do, for example `reward:write` or `users:reassign`. |
| Biometric unlock | Fingerprint unlock in the main phone app. Kept on the device only. |
| X9 boundary | The rule that reward fields and payout dates appear only in client screens and client API shapes. |

## Project and process

| Term | Meaning here |
|---|---|
| Spec | A numbered file in `specs/` (00 to 07). The constitution (00) wins when files disagree. |
| Task file | A file in `specs/tasks/` that says what one piece of work owns and when it is done. |
| Story | A backlog item such as A4 or D1, in spec 02, with acceptance criteria and points. |
| Must, Should, Could | Story priority. Must is needed for the demo; Should and Could are dropped first if time runs out. |
| Definition of Done | Spec 00 section 7: meets the criteria, reviewed, in the repository, consistent with the architecture, tests pass, AI use logged. |
| Seed data | The demo accounts and records made by `npm run db:reset`. All passwords are a shared demo password; no real personal data. |
| Contract | `packages/contracts/openapi.yaml`: every endpoint, its roles (`x-roles`) and shapes. |
