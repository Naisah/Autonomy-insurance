# T063 Web client chat: agent tab, live, paging, reconnect
Status: Done. Merged to main (PR #58, Pixel) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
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
- [x] Playwright: two browsers (client and agent) exchange messages live.
- [x] Unit test: a resend after reconnect uses the same `clientMessageId`.
- [x] Waiting state disables the input.
- [x] `npm test` and `npm run build` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `apps/web/src/features/chat-core/` (socket.ts: one Socket.IO connection per page with the current access token, one refresh on an UNAUTHORIZED handshake, a test factory; useChat.ts: history 30 per page with the before cursor, live `message:new`, optimistic send keyed by `clientMessageId`, an in-order offline queue resent with the same id after reconnect or a lost ack, read position, `access_revoked`; ChatView.tsx: message list with Load older and scroll-up paging, composer with the 2,000 limit and counter, Enter to send, reconnecting banner, disabled reason). `apps/web/src/features/client-chat/` (route `/client/chat`, Agent tab and a disabled AI tab until T064, waiting state). 10 unit tests with a fake socket.
- New dependency: `socket.io-client` in apps/web, the chat transport the contract names.
- Checks: in apps/web `npx vitest run` (41 tests), `npx tsc -b`, `npx vite build`. The server side of the live exchange (under 2 s, one message after a resend) is covered by T034's tests on a real socket server.
- Playwright: `e2e/client-chat.spec.ts` runs the real core-api (REST and Socket.IO) on Postgres in database autonomy_core_e2e, with directory rows inserted directly and auth replaced by page.route plus a local JWKS server. A client and an agent in two browser contexts exchange messages, each arriving within 2 seconds, and a reload shows each message once. Needs `docker compose up -d postgres` and port 4002 free; skips without Postgres. Run with `npx playwright test` in apps/web (6 tests).
- Left: attachments come in T063b, the AI tab in T064.
