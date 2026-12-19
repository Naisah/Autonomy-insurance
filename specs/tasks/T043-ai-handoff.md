# T043 AI handoff to the agent
Status: Ready. Written by Claude Dec 19, 2026 from specs 02 E2 and 03 section 10.
Phase: 5
Tier: T2          Agent: Forge
Stories: E2             Needs: T042, T033
Branch: agent/T043-ai-handoff
Specs to read: 02 E2; 03 section 10; contract tag AI (`/ai/conversation/handoff`), Message kind Handoff
Owns:
- `services/core-api/src/modules/ai/handoff.ts` and its route line in `services/core-api/src/modules/ai/routes.ts`
- `services/core-api/test/ai/handoff.test.ts`
Do not touch: anything else, especially other modules, `services/core-api/prisma/**`, other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `POST /ai/conversation/handoff` posts one summary message (kind Handoff, no sender) into the client's chat, built from the last 6 AI messages (the client's questions only, trimmed). Push it live through the chat event bus.
2. The agent sees only the summary, never the AI transcript. A waiting client still gets the summary (it waits in the conversation); the response says `agentStatus`.
3. Reset `unknown_count` after a handoff.
Done when:
- [ ] Tests: one Handoff message in the client's conversation, readable by the assigned agent, no AI transcript reachable by staff, waiting client gets `agentStatus: Waiting`.
- [ ] `npx vitest run` and `npx tsc --noEmit -p .` pass in services/core-api.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
