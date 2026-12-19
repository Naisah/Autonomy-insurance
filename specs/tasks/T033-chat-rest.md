# T033 Chat REST: conversations, history, send, read
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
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
- [ ] A client cannot read another client's conversation (404).
- [ ] Reassignment: the new agent sees the full history, the old agent is denied (403 or 404 as the access module decides, A5).
- [ ] A waiting client gets NO_AGENT_ASSIGNED on send; reading still works.
- [ ] A repeated `clientMessageId` stores one message.
- [ ] History pages by 30 with `hasMore`; unread counts match after read.
- [ ] Admin gets 403 on every chat route; the authorization matrix test passes.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
