# T085a Mobile client chat, agent tab
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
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
- [ ] Widget tests: waiting state; queued message resends once with the same id.
- [ ] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
