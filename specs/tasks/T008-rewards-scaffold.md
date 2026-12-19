# T008 Scaffold apps/rewards
Status: In review (Stride, PR #44, open since Dec 4, 2026). `flutter test` passes; "app launches on the emulator" still needs a run on the dev laptop.
Phase: 1
Tier: T3          Agent: Stride
Stories: G1             Needs: T007
Branch: agent/T008-rewards-scaffold
Specs to read: 00 sections 4 and 6; 03 sections 9 and 11
Owns:
- `apps/rewards/**`
Do not touch: anything else, especially:
- apps/mobile/**, packages/dart_shared/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Flutter app for Android only that depends on `packages/dart_shared`.
2. One `routes.dart`; placeholder home screen.
3. Debug base URL for rewards-api and auth via `10.0.2.2`.
Done when:
- [ ] `flutter test` runs and passes.
- [ ] App launches on the Android emulator.
Notes (owner answer on T007, Nov 28, 2026):
- Android `applicationId`: `com.autonomyinsurance.rewards`.
- Base URLs come from `--dart-define`: `AUTH_BASE_URL` (default `http://10.0.2.2:4001`), the same name as apps/mobile. For rewards-api use `REWARDS_API_BASE_URL` (default `http://10.0.2.2:4003`, the `PORT` in `services/rewards-api/.env.example`), following the same pattern.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
