# T069 Web agent pending estimates, approve, request changes
Status: Done. Merged to main (PR #62, Pixel) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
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
- [x] Request changes is blocked without a note.
- [x] Approve shows the policy number; a second click does not create a second policy.
- [x] Unit tests and `npx tsc -b` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `apps/web/src/features/agent-estimates/`: `AgentEstimatesPage.tsx` at `/agent/estimates` (already in the agent nav): estimates waiting for review from `GET /agent/estimates?status=Sent`, detail with the breakdown, Approve (button disabled while the request runs; shows "Policy INS-... created for ..." from the response; the server returns the same policy on a repeat), Request changes with a 1 to 500 character note (Send note stays disabled on an empty or blank note). No reward element.
- Checks: `npx vitest run` in apps/web (all files pass; 3 new tests here) and `npx tsc -b`.
