# T086 Mobile estimate
Status: Done. Merged to main (PR #62, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 4
Tier: T2          Agent: Flutterby
Stories: C1, C2, C3, C4             Needs: T081, T036, T080
Branch: agent/T086-mobile-estimate
Specs to read: 02 C1, C2, C3, C4; 06 matching screens; contract tags Estimates and Policies
Owns:
- `apps/mobile/lib/features/estimate/**`
- `apps/mobile/test/features/estimate/**`
Do not touch: anything else, except one registration line where the shell expects it (routes)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Inputs, live premium from dart_shared, breakdown with no discount.
2. Save, list, edit, duplicate, send; Send disabled while waiting.
Done when:
- [x] Widget tests: live premium equals the vectors; Send disabled while waiting.
- [x] `flutter test` and `flutter analyze` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `apps/mobile/lib/features/estimate/`: `estimate_api.dart` (plain Estimate model, breakdown on the device from `dart_shared` premium with the same split as core-api, range messages matching the server's `fields`, `HttpEstimateApi` for list, create, update, duplicate and send), `estimate_screen.dart` (inputs, live premium and breakdown with no discount line, save draft, past estimates with chips, reopen, edit only in Draft or Changes requested with the agent's note, duplicate, Send to agent disabled while waiting).
- Registered as the client Estimate tab in `lib/app/routes.dart` (one line plus imports).
- Checks: `flutter test` in apps/mobile (37 pass; 5 new, including every shared vector) and `flutter analyze` (no errors or warnings; only the existing material.dart deprecation infos).
