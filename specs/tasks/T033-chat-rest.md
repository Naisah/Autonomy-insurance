# T033 Chat REST: conversations, history, send, read
Status: Done. Merged to main (PR #58, Forge) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 3
Tier: T2          Agent: Forge
Stories: B1, B2, B3             Needs: T032, T011, T014
Branch: agent/T033-chat-rest
Specs to read: 02 B1 to B3; 03 sections 5, 5.1 and 7; 04 conversations, conversation_reads, messages; contract tag Chat
Owns:
- `services/core-api/src/modules/chat/**`
- `services/core-api/test/chat/**`
Do not touch: anything else, especially:
- the access module (call `allowRoles`, `can`, `assertCan`; do not edit them)
- other core-api modules, `services/core-api/prisma/**`, other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `GET /conversations`: Client gets their one conversation (created on first use). Agent gets one per assigned client (`reports_to` = agent), with `q` (client name contains) and `unreadOnly`. Manager gets conversations with an Open escalation assigned to them. Cursor paging.
2. `GET /conversations/{id}`: the summary, after the access module's read check (chat action).
3. `GET /conversations/{id}/messages`: newest first, `limit` up to 30, `before` cursor, `hasMore`.
4. `POST /conversations/{id}/messages`: body 1 to 2,000 characters and `clientMessageId`; same write rule as the socket; a waiting client gets NO_AGENT_ASSIGNED; a repeated `clientMessageId` returns the stored message. Message ids are uuidv7 (time-ordered).
5. `POST /conversations/{id}/read`: saves `last_read_message_id`; unread = messages after it not sent by me.
6. Export the service functions (load and check a conversation, send, mark read, DTO mapping) and an event hook so T034 and T033b reuse them and REST sends reach the socket room.
7. Never log message text.
Done when:
- [x] A client cannot read another client's conversation (404).
- [x] Reassignment: the new agent sees the full history, the old agent is denied (403 or 404 as the access module decides, A5).
- [x] A waiting client gets NO_AGENT_ASSIGNED on send; reading still works.
- [x] A repeated `clientMessageId` stores one message.
- [x] History pages by 30 with `hasMore`; unread counts match after read.
- [x] Admin gets 403 on every chat route; the authorization matrix test passes.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `src/modules/chat/` (routes.ts for the five Chat operations; service.ts with openConversation, sendMessage, markRead, history, listConversations, summary and DTO mapping, exported for T034, T033b and T043; events.ts, an in-process `chatEvents` bus that every message writer emits on; uuid.ts, uuidv7 message ids). `test/chat/` (12 tests on Postgres; helpers.ts is shared with the T034 and T039 tests).
- Widened (Claude): `test/matrix/matrix.test.ts` now rebuilds full paths from Fastify's route tree. The old parser read only flat lines, so nested chat routes looked like routes without x-roles. Test-only change.
- Choices inside the spec: the conversation is created on first use (client or agent list). After reassignment the old agent gets 404, as the access module decides (A5). The agent list is sorted by last activity and its cursor is an offset. Unread counts messages after the read position not sent by the viewer (System messages count).
- Checks: `docker compose up -d postgres`, then in services/core-api `npx vitest run` (54 tests) and `npx tsc --noEmit -p .`.
- Left: escalate, resolve and reassign routes are T035.
