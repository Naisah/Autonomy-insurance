# T090a Mobile agent home and chat, Available/Away toggle
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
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
- [ ] Widget tests: counts, list, toggle.
- [ ] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
