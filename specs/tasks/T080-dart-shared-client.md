# T080 dart_shared: generated client, models, token storage, premium
Status: Blocked. Dependency PRs #2, #9, #21 and #18 are merged. Waiting for owner clarification on the file boundary before implementation.
Phase: 2
Tier: T2          Agent: Flutterby
Stories: C2, X3             Needs: T007, T001, T002, T014
Branch: agent/T080-dart-shared-client
Specs to read: 05 section 6; 03 section 11; T002 vectors
Owns:
- `packages/dart_shared/lib/**` except `lib/theme/**`
- `packages/dart_shared/test/**`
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
Questions:
- The Steps require running `swagger_parser`, saving its config and regeneration script in this package, and compiling the generated client. `Owns` allows only `packages/dart_shared/lib/**` (excluding `lib/theme/**`) and `packages/dart_shared/test/**`; it does not allow `pubspec.yaml` or a package-level script/config outside those paths. May T080 expand `Owns` to include the package manifest and generator script/config, including any required dependency declarations?
Handoff:
- What changed: verified all listed dependencies are merged, created `agent/T080-dart-shared-client` from `origin/main`, and recorded the scope question above. No implementation files changed. Draft PR: #41.
- How to run checks: no checks run; implementation is blocked pending the owner answer.
- What is left: resolve the `Owns` boundary question, then generate the client, add models/token storage and premium implementation/tests, run `flutter test` and verify client compilation.
