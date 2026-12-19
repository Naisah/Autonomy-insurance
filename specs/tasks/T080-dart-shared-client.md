# T080 dart_shared: generated client, models, token storage, premium
Status: Done. Merged to main (PR #57, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T2          Agent: Flutterby
Stories: C2, X3             Needs: T007, T001, T002, T014
Branch: agent/T080-dart-shared-client
Specs to read: 05 section 6; 03 section 11; T002 vectors
Owns:
- `packages/dart_shared/lib/**` except `lib/theme/**`
- `packages/dart_shared/test/**`
- `packages/dart_shared/pubspec.yaml` (dependencies and dev dependencies the generated client and `swagger_parser` need; give reasons in Handoff)
- `packages/dart_shared/swagger_parser.yaml` and `packages/dart_shared/tool/**` (generator config and the regenerate script)
Do not touch: anything else, especially:
- apps/rewards/**
- `packages/dart_shared/lib/theme/**`
- services/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Generate the Dart client with the pure-Dart `swagger_parser` (Q7) from `../contracts/openapi.yaml` into `lib/api/`, with its config file and a regenerate script in this package.
2. Models and a token storage interface.
3. Dart premium function in integer centavos; table test over `premium.json`.
Done when:
- [x] `flutter test` passes every T002 vector.
- [x] The client compiles against the current contract.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
- Answered Dec 5, 2026 (from draft PR #41): yes, T080 owns `packages/dart_shared/pubspec.yaml`, the `swagger_parser` config and a regenerate script under `tool/`. Keep the package name and the `lib/theme/**` exports (T009) unchanged in pubspec.yaml. Do not edit apps/mobile or apps/rewards pubspecs.
Handoff:
- Changed: `swagger_parser.yaml` (swagger_parser 2.4: plain models and a standalone Dio client, so no build_runner step) and `tool/generate_api.sh`; generated `lib/api/` (151 files, root class `AutonomyApi(Dio)` with one client per contract tag). `lib/auth/tokens.dart` (AuthTokens from a mobile AuthResult, `TokenStorage` interface, `MemoryTokenStorage` for tests). `lib/premium.dart` (formula v1 in integer centavos with BigInt, round half up, range checks). `lib/dart_shared.dart` exports them.
- pubspec.yaml: `dio` (HTTP client the generated code uses), `flutter` sdk dependency (the theme already imported it), dev `swagger_parser` (generator). Also `.gitignore`: pubspec.lock and .dart_tool are not committed for a package (outside Owns, one-line change).
- Checks: Flutter 3.50.3 stable. In packages/dart_shared: `flutter pub get`, `flutter analyze` (no errors or warnings; 2 infos about material.dart deprecation in lib/theme), `flutter test` (29 tests: every premium vector, client and token tests, theme sample).
- Left: apps implement TokenStorage with secure storage (T081/T083). Regenerate lib/api after any contract change.
