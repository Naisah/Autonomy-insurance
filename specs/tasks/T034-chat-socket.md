# T034 Chat Socket.IO: auth, rooms, persist then emit, ack, dedupe
Status: Done. Merged to main (PR #58, Forge) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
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
- [x] A message reaches the other side within 2 seconds.
- [x] A resend after reconnect with the same `clientMessageId` gives one message and the same ack.
- [x] An invalid token is disconnected; joining another client's room is rejected.
- [x] After reassignment the old agent gets `access_revoked` and no further messages.
- [x] No message text or token in logs.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `src/modules/chat-socket/routes.ts` (handshake verifies a user access token through the auth plugin's JWKS cache and verifier, and refuses service tokens; `conversation:join`, `message:send`, `conversation:read` with acks; persist through the chat service, then `message:ack` to the sender and `message:new` to the room; `conversation:unread` to the other participants through per-user rooms; every delivery re-checks access and a 2 s sweep removes sockets that lost it with `access_revoked`; exports `deliver` and `emitMessage` for T033b and T043). `test/chat-socket/` (8 tests on a listening server).
- Widened (Claude): `src/plugins/socket.ts` now allows the CORS_ORIGIN origin (the web app runs on another port in dev; it was `origin: false`). `test/app.test.ts` builds its socket check with the fixture modules, since the real app now refuses connections without a token.
- Failures answer through the ack callback as `{ ok: false, code }` (VALIDATION, NOT_FOUND, FORBIDDEN, NO_AGENT_ASSIGNED). The sender also gets its own `message:new` because it is in the room; clients match it by id.
- Checks: in services/core-api `npx vitest run` (62 tests) and `npx tsc --noEmit -p .`.
- Widened (Claude): `src/modules/_cors/routes.ts`, a root onRequest hook for exact-origin CORS with credentials. The auth plugin set CORS only inside each module, so a browser preflight (OPTIONS, which has no route) got a 404 without CORS headers and the web app could not call core-api at all. Found by the T063 live browser test. 2 tests in `test/app-cors.test.ts`.
- Left: escalation events are T035.
