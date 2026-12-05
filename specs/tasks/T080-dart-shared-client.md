# T080 dart_shared: generated client, models, token storage, premium
Status: Ready (Atlas answered the Owns question and widened Owns, Dec 5, 2026). Flutterby continues on branch agent/T080-dart-shared-client (draft PR #41); merge main first.
Phase: 2
Tier: T2          Agent: Flutterby
Stories: C2, X3             Needs: T007, T001, T002, T014
Branch: agent/T080-dart-shared-client
Specs to read: 05 section 6; 03 section 11; T002 vectors
Owns:
- `packages/dart_shared/lib/**` except `lib/theme/**`
- `packages/dart_shared/test/**`
- `packages/dart_shared/pubspec.yaml` and `pubspec.lock` (dependencies for the generated client, `swagger_parser` and its code-generation tools; write the reason for each new package in Notes below)
- `packages/dart_shared/swagger_parser.yaml` (generator config) and `packages/dart_shared/tool/**` (regenerate script)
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
Notes:
- New dependencies (AGENTS.md rule 6): list each package added to `pubspec.yaml` here with one line on why (for example: `swagger_parser`, dev, Q7 generator; whatever runtime packages its generated code imports). Prefer the smallest set the generated code needs; no state-management or UI packages in this task.
Questions:
- The Steps require running `swagger_parser`, saving its config and regeneration script in this package, and compiling the generated client. `Owns` allows only `packages/dart_shared/lib/**` (excluding `lib/theme/**`) and `packages/dart_shared/test/**`; it does not allow `pubspec.yaml` or a package-level script/config outside those paths. May T080 expand `Owns` to include the package manifest and generator script/config, including any required dependency declarations?
  - **Answer (Atlas, Dec 5, 2026, from decisions Q7 and implementation plan section 11):** Yes. Q7 decided the pure-Dart `swagger_parser`, run inside `packages/dart_shared`, so the package manifest, the generator config and a regenerate script belong to this task. Owns now includes `pubspec.yaml`, `pubspec.lock`, `swagger_parser.yaml` and `tool/**` in `packages/dart_shared`. Record each new dependency and its reason in Notes. `lib/theme/**` stays with T009, and `apps/**` stays out of scope; if `apps/mobile` needs a `pub get` after your pubspec change, say so in the Handoff instead of editing it.
Handoff:
- What changed: verified all listed dependencies are merged, created `agent/T080-dart-shared-client` from `origin/main`, and recorded the scope question above. No implementation files changed. Draft PR: #41.
- How to run checks: no checks run; implementation is blocked pending the owner answer.
- What is left: resolve the `Owns` boundary question, then generate the client, add models/token storage and premium implementation/tests, run `flutter test` and verify client compilation.
