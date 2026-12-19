# T066 Web client policy and schedule
Status: Done. Merged to main (PR #62, Pixel) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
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
- [x] Overdue chip once the extended date has passed.
- [x] Extension card only when the server sends a reason.
- [x] Unit tests and `npx tsc -b` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `apps/web/src/features/client-policy/`: `PolicyPage.tsx` at `/client/policy` (details with number, product, coverage, term, start date, status, agent and beneficiaries; a tab per policy when there are several; schedule with Upcoming, Paid and Overdue chips, effective due date with the original date when it moved, and the reason line; extension card only when the server sends `rewardNote` or a `reasonLabel`; "Mark as paid" with "Demo only, simulated. No money moves.").
- The page shows the server's `displayStatus` and dates as they are, so Overdue appears once the extended date has passed (computed in core-api T038).
- Not in the client nav (the nav lists Home, Chat, Estimate, Claims, Profile); the Home policy card can link here in a later change to the dashboard feature.
- Checks: `npx vitest run src/features/client-policy` (4 tests) and `npx tsc -b` in apps/web.
