# T085a Mobile client chat, agent tab
Status: Done. Merged to main (PR #60, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 3
Tier: T2          Agent: Flutterby
Stories: B1, B3             Needs: T081, T034, T080
Branch: agent/T085a-mobile-client-chat
Specs to read: 02 B1, B3; 03 section 7; 06 mobile/client-chat; contract tag Chat and the real-time chat description
Owns:
- `apps/mobile/lib/features/chat/**`
- `apps/mobile/test/features/chat/**`
Do not touch: anything else, especially `apps/mobile/lib/app/**` (only add the route through the existing registration point), packages/dart_shared/**, services/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Notes: new dependency `socket_io_client` in apps/mobile (the contract's chat transport).
Steps:
1. Agent tab: history (30, older on scroll up), live messages over Socket.IO with the access token.
2. Keyboard-safe composer, 1 to 2,000 characters; queue while offline with a reconnect banner; resend with the same `clientMessageId`.
3. Waiting client: input disabled with "You're waiting for an agent".
Done when:
- [x] Widget tests: waiting state; queued message resends once with the same id.
- [x] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `lib/features/chat/`: `chat_models.dart` (message, conversation row, `mergeMessages`), `chat_api.dart` (REST over `CoreApi`; `SocketChatTransport` with the access token in the handshake, refresh once on `UNAUTHORIZED`, never emits while offline so the library does not buffer a second copy), `chat_controller.dart` (history 30, older on scroll up, optimistic send keyed by `clientMessageId`, offline queue flushed one at a time on connect, mark read, revoked), `chat_view.dart` (shared with T090a: reversed list, reconnecting banner, composer 1 to 2,000 characters inside `SafeArea`, counter past 1,800), `client_chat_screen.dart` (waiting client: no chat opened, input disabled with "You're waiting for an agent").
- Registered as `client/Chat` in `lib/app/routes.dart` (the registration point). New dependency `socket_io_client` ^3.1.6 in apps/mobile/pubspec.yaml, as the Notes say.
- Checks: `flutter test` (27 passed, 8 new) and `flutter analyze` (no errors or warnings) in apps/mobile.
- Left: the Socket.IO transport is covered with a fake; a run on the emulator against a live core-api is still to do.
