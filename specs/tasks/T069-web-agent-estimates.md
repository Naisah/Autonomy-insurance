# T069 Web agent pending estimates, approve, request changes
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 4. Start only when every task in Needs is merged to main.
Phase: 4
Tier: T2          Agent: Pixel
Stories: C4             Needs: T068, T037
Branch: agent/T069-web-agent-estimates
Specs to read: 02 C4; 06 matching screens; contract tags Estimates and Policies
Owns:
- `apps/web/src/features/agent-estimates/**`
Do not touch: anything else, except one registration line where the shell expects it (routes)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Pending estimates list on the agent desk (`GET /agent/estimates`).
2. Detail with breakdown; Approve shows the new policy number; Request changes needs a note.
3. No reward element.
Done when:
- [ ] Request changes is blocked without a note.
- [ ] Approve shows the policy number; a second click does not create a second policy.
- [ ] Unit tests and `npx tsc -b` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
