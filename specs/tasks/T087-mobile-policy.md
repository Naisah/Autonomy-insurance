# T087 Mobile policy
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 4. Start only when every task in Needs is merged to main.
Phase: 4
Tier: T2          Agent: Flutterby
Stories: C5, G5             Needs: T081, T038
Branch: agent/T087-mobile-policy
Specs to read: 02 C5, G5; 06 matching screens; contract tags Estimates and Policies
Owns:
- `apps/mobile/lib/features/policy/**`
- `apps/mobile/test/features/policy/**`
Do not touch: anything else, except one registration line where the shell expects it (routes)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Policy details and schedule list with Upcoming, Paid, Overdue chips.
2. Extension card only when the server sends a reason; demo pay labeled.
Done when:
- [ ] Widget tests: chips and the extension card.
- [ ] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
