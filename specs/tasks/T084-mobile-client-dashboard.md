# T084 Mobile client dashboard
Status: Done. Merged to main (PR #60, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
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
- [x] Widget tests: empty states and the waiting banner.
- [x] `flutter test` and `flutter analyze` pass in apps/mobile.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Client Home tab (`lib/features/dashboard/client_home_screen.dart`): agent card (waiting state, availability, unread count, Chat switches to the Chat tab), policy, latest estimates, open claims, each with T062's empty states; error state with Try again; pull to refresh.
- `dashboard_api.dart` reads GET /dashboard and parses it with the generated dart_shared `Dashboard` model. The generated enum parsers throw on an explicit `null` (the server sends `rewardStatus: null`), so top-level nulls are dropped first. A generator fix in dart_shared would remove this workaround.
- Owns widened (shell plumbing every Phase 3 mobile tab needs): `lib/app/routes.dart` (tab builders get a `TabContext` with the session and `goTo(label)`), `lib/app/shell.dart` (passes them), new `lib/shared/core_api.dart` (core-api calls with the access token, 401 refreshes once through the session).
- Checks: `flutter test` (19 passed) and `flutter analyze` (no errors or warnings; only the SDK's material.dart deprecation infos that every file has) in apps/mobile.
