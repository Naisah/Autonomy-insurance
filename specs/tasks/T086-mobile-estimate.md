# T086 Mobile estimate
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 4. Start only when every task in Needs is merged to main.
Phase: 4
Tier: T2          Agent: Flutterby
Stories: C1, C2, C3, C4             Needs: T081, T036, T080
Branch: agent/T086-mobile-estimate
Specs to read: 02 C1, C2, C3, C4; 06 matching screens; contract tags Estimates and Policies
Owns:
- `apps/mobile/lib/features/estimate/**`
- `apps/mobile/test/features/estimate/**`
Do not touch: anything else, except one registration line where the shell expects it (routes)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Inputs, live premium from dart_shared, breakdown with no discount.
2. Save, list, edit, duplicate, send; Send disabled while waiting.
Done when:
- [ ] Widget tests: live premium equals the vectors; Send disabled while waiting.
- [ ] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
