# T066 Web client policy and schedule
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 4. Start only when every task in Needs is merged to main.
Phase: 4
Tier: T2          Agent: Pixel
Stories: C5, G5             Needs: T060, T038
Branch: agent/T066-web-client-policy
Specs to read: 02 C5, G5; 06 matching screens; contract tags Estimates and Policies
Owns:
- `apps/web/src/features/client-policy/**`
Do not touch: anything else, except one registration line where the shell expects it (routes)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Policy details: number, product, coverage, term, status, beneficiaries, agent.
2. Schedule with Upcoming, Paid, Overdue chips and effective due dates; extension card "Due date extended by N days. Based on your Rewards activity" only when `rewardNote` or `reasonLabel` is present.
3. "Mark as paid" labeled "Demo only, simulated".
Done when:
- [ ] Overdue chip once the extended date has passed.
- [ ] Extension card only when the server sends a reason.
- [ ] Unit tests and `npx tsc -b` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
