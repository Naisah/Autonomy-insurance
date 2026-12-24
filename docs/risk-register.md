# Risk register

Course deliverable 2 (docs/deliverables-map.md). This is a first draft from the specs, the build log and what went wrong during the build, written on Dec 25, 2026.

Likelihood and impact are rated Low, Medium or High. **The team should fill in each Owner,** check the ratings, and review the register at each sprint review. Mark a risk Closed when it can no longer happen.

| # | Risk | Likelihood | Impact | What we do about it | Owner | Status |
|---|---|---|---|---|---|---|
| R1 | **Deadline.** The work is not finished by Jan 4, 2027, and the holidays fall inside the last sprint. | Medium | High | Must stories first; Should and Could are dropped first (spec 00 s8). All Must and Should stories are built; the rest is documentation and polish. | (team) | Open |
| R2 | **Demo laptop fails on the day.** A crash, a Windows update, or Docker Desktop not starting. | Medium | High | Decision H7 plans `docker-compose.demo.yml` to run the stack on another laptop, plus fallback APKs; neither exists yet (hosting tasks T116, T117). Docker Desktop does not start by itself on the main laptop, so start it before the demo. Rehearse with `scripts/demo-reset.ps1`. | (team) | Open |
| R3 | **Emulator or phone misbehaves in the demo.** | Medium | Medium | Decision H5 plans signed APKs installed on the demo phone the day before (task T117, not built yet), with the emulator as backup. The demo script covers both. | (team) | Open |
| R4 | **The phone app works in tests but not on a device.** Seen three times: Rewards sign-in, the fingerprint switch, and the claim form behind the keyboard all passed tests and failed on the emulator. | High | Medium | Check each phone change by hand on the emulator before merging, not only with `flutter test`. Record what was checked in the task file. | (team) | Open |
| R5 | **Changes merged into the wrong branch.** PRs 77 and 78 were merged into stacked branches, not `main`. | Medium | Medium | PR 79 lands them on `main`. New PRs target `main` directly. Before a demo, check `main` contains every merged PR. | (team) | Open |
| R6 | **AI provider down or out of free quota during the demo.** | Medium | Low | The bot falls back to canned FAQ answers, so the demo keeps working. Without a key, the fake provider answers from the FAQ files. | (team) | Open |
| R7 | **Coding agents run out of quota or produce wrong code.** | Medium | Medium | Small task files with clear owners; every change needs tests and a human review; AI use is logged (docs/ai-use-log.md). | (team) | Open |
| R8 | **A secret or real personal data reaches git.** | Low | High | `.env` files are git-ignored; secrets live only in the hosts' settings (decision H8); seed data is made up; run a secret scan before deploy PRs. | (team) | Open |
| R9 | **An access rule is broken.** For example, an admin sees chats, or an agent sees a payout date. | Low | High | Checks run on the server (spec 02 X1). The access-matrix test is generated from the contract's `x-roles` and runs on every core-api test run. Separate response shapes keep reward fields out of staff APIs (X9). | (team) | Open |
| R10 | **Demo data drifts.** Tests or practice runs leave extra users, claims or a lapsed policy, and the demo shows the wrong state. | High | Medium | Reset with `npm run db:reset` in each service (or `scripts/demo-reset.ps1`) before every rehearsal and the demo. Check: 12 users, one waiting. `claim_events` cannot be deleted, so reset the database instead of cleaning by hand. | (team) | Open |
| R11 | **Port clash on the laptop.** The e2e tests cannot start their own services while the demo is running on 4001 to 4003 and 5173. | High | Low | The live chat e2e test skips with a note. Stop the demo before running e2e, or use a second stack on 41xx ports (HANDOFF.md). | (team) | Open |
| R12 | **Hosted demo on free tiers is slow or asleep.** Free hosts sleep when idle, and background jobs run in the web process (decision H9). | Medium | Medium | Wake the services before the demo. Jobs catch up when they start. The local stack is the fallback. Hosting is done last. | (team) | Open |
| R13 | **A behaviour pick the team did not choose.** D-P1 to D-P3 were built without the team's answer. | Medium | Low | Each is recorded in docs/decisions.md as "picked for now", with a short undo note in BUG-2026-12-25-1. | (team) | Open |
| R14 | **Rubric items missed.** For example, the clickable prototype (deliverable 12) is still undecided, and the Scrum guide needs the real sprint records. | Medium | High | docs/deliverables-map.md tracks every deliverable. **Team to fill in:** a decision on the prototype, and the sprint records for docs/sprints/. | (team) | Open |
| R15 | **Only one person can run the project.** Setup steps live on one laptop. | Medium | Medium | HANDOFF.md and docs/seed-readme.md explain setup, tests and the demo reset. A second teammate should run the demo once from a fresh clone. | (team) | Open |

## Team to fill in
- An Owner for each risk.
- Risks only the team knows: availability over the holidays, who presents, how teammates' laptops are set up, and the professor's demo rules.
- The date of each review, in this section, for example: "Reviewed Dec 29 at the sprint 4 review: R5 closed".
