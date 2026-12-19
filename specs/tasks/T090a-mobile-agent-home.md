# T090a Mobile agent home and chat, Available/Away toggle
Status: Done. Merged to main (PR #60, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 3
Tier: T2          Agent: Flutterby
Stories: B2, F1, A4             Needs: T081, T034, T027, T085a
Branch: agent/T090a-mobile-agent-home
Specs to read: 02 B2, F1, A4; 06 mobile/agent-home and mobile/agent-chat
Owns:
- `apps/mobile/lib/features/agent/**`
- `apps/mobile/test/features/agent/**`
Do not touch: anything else (reuse `apps/mobile/lib/features/chat/**` widgets without editing them), packages/dart_shared/**, services/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Agent home: counts from `GET /dashboard`, assigned client list from `GET /conversations` with unread badges.
2. Tapping a client opens the agent chat (same live chat as T085a).
3. Available/Away toggle with `PUT /me/availability`.
4. No reward element anywhere.
Done when:
- [x] Widget tests: counts, list, toggle.
- [x] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `lib/features/agent/`: `agent_api.dart` (counts from GET /dashboard parsed as AgentDashboardStaff; PUT /me/availability on services/auth), `agent_home_screen.dart` (Available/Away switch that rolls back with a message if the call fails, four counts, client list from GET /conversations with search and unread badges that update live from `conversation:unread`), `agent_chat_screen.dart` (the shared T085a `ChatView` and `ChatController`, unchanged).
- Registered `agent/Clients` (home with counts) and `agent/Chats` (the same list without counts) in `lib/app/routes.dart`; a tap pushes the agent chat.
- No reward element: the test checks no reward, points or level wording appears.
- Checks: `flutter test` (32 passed, 5 new) and `flutter analyze` (no errors or warnings) in apps/mobile.
- Left: an emulator run against live services.
