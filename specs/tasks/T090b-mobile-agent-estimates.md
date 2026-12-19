# T090b Mobile agent review estimate
Status: Done. Merged to main (PR #62, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 4
Tier: T2          Agent: Flutterby
Stories: C4             Needs: T090a, T037
Branch: agent/T090b-mobile-agent-estimates
Specs to read: 02 C4; 06 matching screens; contract tags Estimates and Policies
Owns:
- `apps/mobile/lib/features/agent-estimates/**`
- `apps/mobile/test/features/agent-estimates/**`
Do not touch: anything else, except one registration line where the shell expects it (routes)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Pending estimates list and detail.
2. Approve shows the policy number; Request changes needs a note.
3. No reward element.
Done when:
- [x] Widget tests: note required, approve shows the number.
- [x] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `apps/mobile/lib/features/agent-estimates/`: `agent_estimates_api.dart` (plain EstimateStaff model; pending list, approve returning the policy number, request changes), `agent_estimates_screen.dart` (estimates waiting for review; detail with the breakdown; Approve disabled while it runs and then shows "Approved. Policy INS-... created."; Request changes with a 1 to 500 character note, Send note disabled when blank; the list shows a banner after approval). No reward element.
- Registered as the agent Estimates tab in `lib/app/routes.dart`.
- Checks: `flutter test` in apps/mobile (44 pass; 3 new) and `flutter analyze` (no errors or warnings).
