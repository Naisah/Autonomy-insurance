# T034 Chat Socket.IO: auth, rooms, persist then emit, ack, dedupe
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
Phase: 3
Tier: T1          Agent: Forge
Stories: B1             Needs: T033
Branch: agent/T034-chat-socket
Specs to read: 02 B1; 03 section 7; contract description "Real-time chat"
Owns:
- `services/core-api/src/modules/chat-socket/**`
- `services/core-api/test/chat-socket/**`
Do not touch: anything else, especially:
- `services/core-api/src/modules/chat/**` (use its exported service and event hook)
- `services/core-api/src/plugins/**`, `services/core-api/prisma/**`, other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Handshake `auth.token`: verify as the auth plugin does (JWKS, audience core-api, user token only); otherwise disconnect.
2. `conversation:join`: re-check read access every time; ack `{ ok }` or `{ ok: false, code }`; room `conv:{id}`.
3. `message:send`: validate, persist through the chat service, then `message:ack` to the sender, `message:new` to the room and `conversation:unread` to the other side. Dedupe by `clientMessageId`.
4. `conversation:read`: same as the REST read.
5. Forward REST-sent messages from the chat event hook to the room. Export an emitter for T033b.
6. Access re-check: before each emit to a socket and on a short sweep, a socket that lost access gets `access_revoked` and leaves the room.
Done when:
- [ ] A message reaches the other side within 2 seconds.
- [ ] A resend after reconnect with the same `clientMessageId` gives one message and the same ack.
- [ ] An invalid token is disconnected; joining another client's room is rejected.
- [ ] After reassignment the old agent gets `access_revoked` and no further messages.
- [ ] No message text or token in logs.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
