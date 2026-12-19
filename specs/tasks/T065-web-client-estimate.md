# T065 Web client estimate
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 4. Start only when every task in Needs is merged to main.
Phase: 4
Tier: T2          Agent: Pixel
Stories: C1, C2, C3, C4             Needs: T060, T036, T002
Branch: agent/T065-web-client-estimate
Specs to read: 02 C1, C2, C3, C4; 06 matching screens; contract tags Estimates and Policies
Owns:
- `apps/web/src/features/client-estimate/**`
Do not touch: anything else, except one registration line where the shell expects it (routes)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Inputs with range messages; live premium from the shared formula (under 300 ms, no request); breakdown base, adjustments, total; no discount line.
2. Save draft, past estimates list with status chips, reopen, edit (Draft or Changes requested), duplicate; show the agent note.
3. Send to agent, disabled with "You're waiting for an agent" while waiting.
Done when:
- [ ] The local premium equals the server preview for every vector.
- [ ] No discount anywhere; Send disabled while waiting.
- [ ] `npx vitest run` and `npx tsc -b` pass in apps/web.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
