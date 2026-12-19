# T080 dart_shared: generated client, models, token storage, premium
Status: In review (PR #57, built by Claude Dec 17, 2026; commits missed the PR #56 merge). Needs a human merge (touches services/*/prisma and apps/mobile).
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
- [ ] `flutter test` passes every T002 vector.
- [ ] The client compiles against the current contract.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
- Answered Dec 5, 2026 (from draft PR #41): yes, T080 owns `packages/dart_shared/pubspec.yaml`, the `swagger_parser` config and a regenerate script under `tool/`. Keep the package name and the `lib/theme/**` exports (T009) unchanged in pubspec.yaml. Do not edit apps/mobile or apps/rewards pubspecs.
Handoff: (agent fills in: what changed, how to run checks, what is left)
