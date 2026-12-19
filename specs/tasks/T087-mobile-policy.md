# T087 Mobile policy
Status: Done. Merged to main (PR #62, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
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
- [x] Widget tests: chips and the extension card.
- [x] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `apps/mobile/lib/features/policy/`: `policy_api.dart` (plain PolicyClient and ScheduleItemClient models; list, schedule, demo pay), `policy_screen.dart` (details with agent and beneficiaries, a chip per policy when there are several, schedule with Upcoming, Paid and Overdue chips as the server sends them, effective due date with the original when it moved and the reason line, extension card only when the server sends `rewardNote` or a `reasonLabel`, "Mark as paid" with "Demo only, simulated. No money moves.").
- Owns widened: `lib/features/dashboard/client_home_screen.dart` gets an optional `onOpenPolicy` and a "View" action on the policy card; `lib/app/routes.dart` pushes the policy screen from it (the client has no Policy tab).
- Checks: `flutter test` in apps/mobile (41 pass; 4 new) and `flutter analyze` (no errors or warnings).
