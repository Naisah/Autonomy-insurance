# T063 Web client chat: agent tab, live, paging, reconnect
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
Phase: 3
Tier: T2          Agent: Pixel
Stories: B1, B3             Needs: T060, T034
Branch: agent/T063-web-client-chat
Specs to read: 02 B1, B3; 03 section 7; 06 web/client-chat; contract tag Chat and the real-time chat description
Owns:
- `apps/web/src/features/client-chat/**`
- `apps/web/src/features/chat-core/**` (socket connection, message list and composer shared with T068)
- `apps/web/e2e/client-chat.spec.ts`
Do not touch: anything else, especially `apps/web/src/app/**`, `apps/web/src/shared/**`, services/**, packages/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Notes: new dependency `socket.io-client` in apps/web (the contract's chat transport).
Steps:
1. Route `/client/chat` with an Agent tab (the AI tab comes in T064; show it as a disabled placeholder).
2. Load the conversation and the last 30 messages; older ones on scroll up.
3. Socket connect with the access token; join the room; live `message:new`; mark read when visible.
4. Composer: 1 to 2,000 characters, empty cannot send; optimistic message with `clientMessageId`; queue while offline, "Reconnecting" banner, resend with the same id.
5. Waiting client: input disabled with "You're waiting for an agent".
Done when:
- [ ] Playwright: two browsers (client and agent) exchange messages live.
- [ ] Unit test: a resend after reconnect uses the same `clientMessageId`.
- [ ] Waiting state disables the input.
- [ ] `npm test` and `npm run build` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
