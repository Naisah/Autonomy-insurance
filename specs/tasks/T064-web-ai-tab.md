# T064 Web AI assistant tab
Status: Done (PR pending review). Built Dec 20, 2026.
Phase: 5
Tier: T2
Stories: E1, E2             Needs: T060, T042, T043
Branch: phase/5-ai-tabs
Specs to read: 03 section 10; 06 `web/client-chat`; contract tag `AI`
Owns:
- `apps/web/src/features/client-ai/**`
Do not touch: anything else, except one registration line where the shell expects it (routes)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Build `AiChat` component loading `GET /ai/conversation`, showing User messages on the right and Assistant messages on the left, with "AI assistant" header and disclaimer, muted style for `refused: true`, 1-1,000 char composer calling `POST /ai/conversation/messages`, and "Clear my AI chat" calling `DELETE /ai/conversation/messages` after confirm.
2. Add "Talk to my agent" button (highlighted when `handoffSuggested: true`) calling `POST /ai/conversation/handoff`, showing "Sent to your agent" with a link to `/client/chat` when `agentStatus: "Assigned"`, or "You're waiting for an agent. Your message will be delivered once one is assigned." when `"Waiting"`.
3. Handle `RATE_LIMITED` (429) and `AI_UNAVAILABLE` (503) while keeping "Talk to my agent" working, and keep the AI tab enabled for clients without an agent.
4. Register `/client/assistant` in `route.ts` and write Vitest tests in `ai.test.tsx`.
Done when:
- [x] Messages load, send appends both messages, "AI assistant" label is visible, refused replies are muted, clear empties the list.
- [x] Handoff shows "Sent to your agent" (Assigned) or waiting text (Waiting); 429 shows limit text; 503 keeps the agent button working; works without an assigned agent.
- [x] `npx vitest run` and `npx tsc -b` pass in `apps/web`.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `apps/web/src/features/client-ai/`: `AiChat.tsx` (loads `GET /ai/conversation`, renders User/Assistant bubbles with muted styling for `refused: true`, 1–1,000 char composer calling `POST /ai/conversation/messages`, "Talk to my agent" button highlighted on `handoffSuggested: true` calling `POST /ai/conversation/handoff` with Assigned/Waiting banners, `RATE_LIMITED` 429 and `AI_UNAVAILABLE` 503 handling, "Clear my AI chat" with confirm calling `DELETE /ai/conversation/messages`, always enabled for waiting clients), `route.ts` (`/client/assistant`), `ai.test.tsx` (6 tests with mocked `fetch`).
- Note: `apps/web/src/features/client-chat/ClientChatPage.tsx` still has its disabled "AI assistant" tab button because `client-chat/**` is outside T064's Owns boundary; `/client/assistant` is auto-discovered from `route.ts`.
- Checks: `npx vitest run` (11 files, 69 tests) and `npx tsc -b` in `apps/web` passed.
