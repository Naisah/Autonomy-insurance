# T084 Mobile client dashboard
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
Phase: 3
Tier: T3          Agent: Flutterby
Stories: F4             Needs: T081, T039, T080
Branch: agent/T084-mobile-client-dashboard
Specs to read: 02 F4; 06 mobile/client-dashboard; design/stitch/mobile; design/design-system.md
Owns:
- `apps/mobile/lib/features/dashboard/**`
- `apps/mobile/test/features/dashboard/**`
Do not touch: anything else, especially `apps/mobile/lib/app/**`, packages/dart_shared/**, services/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Client home tab reads `GET /dashboard` through dart_shared.
2. Same cards and empty states as T062; waiting banner.
Done when:
- [ ] Widget tests: empty states and the waiting banner.
- [ ] `flutter test` and `flutter analyze` pass in apps/mobile.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
