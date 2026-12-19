# T065 Web client estimate
Status: Done. Merged to main (PR #62, Pixel) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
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
- [x] The local premium equals the server preview for every vector.
- [x] No discount anywhere; Send disabled while waiting.
- [x] `npx vitest run` and `npx tsc -b` pass in apps/web.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `apps/web/src/features/client-estimate/`: `premium.ts` (live premium from `packages/contracts/src/premium.ts`, the same breakdown split as core-api, range messages matching the server's `fields`), `EstimatePage.tsx` (inputs, live premium and breakdown with no discount line, save draft, past estimates with status chips, reopen, edit only in Draft or Changes requested, the agent's note, duplicate, Send to agent disabled with "You're waiting for an agent" while waiting), `route.ts` (`/client/estimate`, already in the client nav).
- The local premium equals the expected value of every shared vector; core-api's T036 test checks the server preview against the same vectors, so the two agree.
- Checks: `npx vitest run src/features/client-estimate` (9 tests) and `npx tsc -b` in apps/web.
