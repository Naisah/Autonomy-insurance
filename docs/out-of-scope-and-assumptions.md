# Out of scope and assumptions

Course deliverable 5 (docs/deliverables-map.md). Drawn from specs 00 to 07, docs/decisions.md and what is built on `main` as of Dec 25, 2026.

> **For the team:** the project guide's sections 9 and 10 are not in the repository. Check this list against them and add anything the guide names that is missing here.

## 1. Out of scope

### Money and insurance decisions
- **Real payments.** No payment provider and no card or bank details. "Mark as paid" is a demo button that only records the payment (spec 00 principle 5, spec 02 X7).
- **Real underwriting.** An agent approves an estimate by hand. There is no medical check, risk scoring or document check.
- **Real claim judging.** The agent decides each claim by hand. There are no fraud checks, no contract rules and no legal deadlines.
- **Grace periods and policy lapse.** A premium past its effective due date only shows as Overdue. Nothing lapses or closes a policy by itself.
- **Premium discounts.** Rewards only add days to pay or delay payouts. They never lower a premium or a payout.
- **Real-world Rewards effects.** Real insurers pay valid claims as the contract and law require, and do not tie payouts to activity data. The delay is a course simulation, and each screen that shows it says "Simulated for this course demo".
- **Changing a policy after it starts.** No change of coverage, term or beneficiaries, and no cancellation flow.

### Files and documents
- **Claim document storage.** A claim keeps only file names and sizes. The file itself never leaves the device (decision M4).
- **Real personal documents.** Chat attachments are stored, but only simulated documents should be used. The app tells users not to upload real ones. There is no virus scan.
- **Editing or deleting files.** Files sent in chat cannot be edited or deleted in the demo.

### Accounts
- **Self-service password reset.** A6 is a Could story and is not built.
- **Email or SMS.** Notifications are in-app only (the bell). No emails or texts are sent.
- **Two-factor sign-in.** Only passwords, plus fingerprint unlock on the phone, which is kept on the device.
- **Deleting accounts.** Staff accounts can be deactivated, not deleted. Client accounts are not removed in the demo.

### Chat and the AI assistant
- **Typing and online indicators.** A Could item that is not built.
- **Personal advice from the bot.** The bot answers general questions from about 20 FAQ entries. It never sees the client's own policy, estimate or claim data, and gives no legal or financial advice, exact premiums or claim decisions.
- **Other languages.** English only.
- **Files to the bot.** The bot never receives files, and a handoff summary never contains one.

### Platforms and running the system
- **iOS.** Android only (decision Q3).
- **Production deployment.** The demo runs locally on one laptop with one emulator. A free-tier hosted demo is planned for the end (docs/deployment-plan.md), but production hosting, backups, monitoring and uptime are out of scope.
- **Scale.** The demo is sized for a handful of users: 12 seeded accounts, one Postgres, no load testing.
- **Real step counts.** "Use sample data" is enough for the demo; no real phone is required (decision Q10).

## 2. Assumptions

### Product rules (spec 00 section 8, spec 02)
- All human agents have the same authority. There is no specialty field.
- Thresholds, rates and day counts are sample values that the Admin can edit: the premium base rate 0.70, the step bands 5,000 / 8,000 / 12,000, the level bands 200 / 400 / 600 points, extensions of 7 / 14 / 21 days, payout delays of 3 / 5 / 7 days, 7 standard processing days and a default client limit of 10.
- The premium formula is the team's linear version (example: ₱2,000,000 for 20 years at age 30 costs ₱1,818.88 a month). Web, phone and server use the same test vectors.
- A policy starts on the 1st of the month after the agent approves it.
- A month of Rewards points is one calendar month in Manila time. It closes at month end; the demo can close it early.
- Dates follow Manila time (UTC+8), including "today" for event dates and the end of a Rewards day.

### Picked for now, the team to confirm (docs/decisions.md D-P1 to D-P3)
- A claim cannot be for an event before the policy started. A new policy takes claims only from its start date.
- Two "I don't know" answers from the bot only suggest the handoff. Nothing is sent until the client taps "Talk to my agent".
- The Admin can move a client to any active agent, in any team. A manager only within the team.

### Data and privacy
- All seed data is made up. There is no real personal data in the repository, and the demo accounts share one demo password.
- Secrets stay in git-ignored `.env` files and the hosts' settings, never in git (decision H8).
- Admins see counts and settings, never chat content. Managers see a chat only while it is escalated.

### Course and team
- Deadline: Jan 4, 2027 (decision Q2). If time runs short, Should and Could stories are dropped first.
- **Team to fill in:** whether a presentation or live demo is required (deliverables map, item 17).
- **Team to fill in:** who owns the Gemini API key (Q13). Without a key, the bot uses the fake provider, which answers from the FAQ files.
- **Team to fill in:** which laptop runs the local fallback on demo day (about 16 GB RAM).
