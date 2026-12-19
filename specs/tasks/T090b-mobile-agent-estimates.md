# T090b Mobile agent review estimate
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 4. Start only when every task in Needs is merged to main.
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
- [ ] Widget tests: note required, approve shows the number.
- [ ] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
