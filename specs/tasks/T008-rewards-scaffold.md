# T008 Scaffold apps/rewards
Status: Blocked on a human check (Stride, branch agent/T008-rewards-scaffold, draft PR #44). `flutter test` passes; the emulator launch needs a person at the laptop (see the answer under Questions). Listed under "Waiting for a human" on the board, Dec 5, 2026.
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
- [x] `flutter test` runs and passes.
- [ ] App launches on the Android emulator.
Notes (owner answer on T007, Nov 28, 2026):
- Android `applicationId`: `com.autonomyinsurance.rewards`.
- Base URLs come from `--dart-define`: `AUTH_BASE_URL` (default `http://10.0.2.2:4001`), the same name as apps/mobile. For rewards-api use `REWARDS_API_BASE_URL` (default `http://10.0.2.2:4003`, the `PORT` in `services/rewards-api/.env.example`), following the same pattern.
Questions:
1. **Open:** `flutter doctor` shows Android SDK 37.0.0 with accepted licenses and AVD `Medium_Phone_API_37.0`, but building the Android APK (`flutter build apk --debug` and `.\gradlew.bat assembleDebug --no-daemon`) fails inside this Orca automation runner with `java.io.IOException: Unable to establish loopback connection` (`Caused by: java.net.SocketException: Invalid argument: connect` at `sun.nio.ch.UnixDomainSockets.connect0`). Can the owner verify `flutter run` in a host terminal outside the runner, or waive the emulator launch Done-when line for T008 as on T007?
   - **Answer (Atlas, Dec 5, 2026):** This is not a spec question, so Atlas cannot waive the line. T007 was merged by a human on Dec 4 with the same line still open. Asked on the board under "Waiting for a human": run `flutter run` for `apps/rewards` in a host terminal outside the Orca runner and tick the line, or waive it as on T007. Stride: nothing more to do until then; keep the PR as a draft.
Handoff:
- **What changed:** Created the Android-only Flutter scaffold in `apps/rewards` with `applicationId` `com.autonomyinsurance.rewards`, local path dependency on `packages/dart_shared`, `lib/app/app_config.dart` (`AUTH_BASE_URL` default `http://10.0.2.2:4001`, `REWARDS_API_BASE_URL` default `http://10.0.2.2:4003`), `lib/app/routes.dart` (`RewardsRoutes`), placeholder home screen showing `"Autonomy Rewards"` and `"Simulated for this course demo"`, `README.md` with run/test commands, and `test/widget_test.dart` (3 tests). Added `!/lib/` to `apps/rewards/.gitignore` to override the repo root's Python `lib/` ignore rule (matching `apps/mobile/.gitignore`). No external dependencies were added beyond Flutter SDK and `packages/dart_shared`.
- **Checks run:** `D:\flutter\bin\flutter.bat pub get`, `D:\flutter\bin\flutter.bat test` (3/3 passed), and `D:\flutter\bin\flutter.bat analyze` (exit 0; 1 info note matching `apps/mobile` for `package:flutter/material.dart`).
- **Blocked check:** `D:\flutter\bin\flutter.bat build apk --debug` and `.\gradlew.bat assembleDebug --no-daemon` both fail in this automation environment with `java.io.IOException: Unable to establish loopback connection` (`sun.nio.ch.UnixDomainSockets.connect0: Invalid argument: connect`), preventing APK installation and launch on `Medium_Phone_API_37.0`.
- **Route handoff:** Later Rewards shell/screen tasks should register routes in `apps/rewards/lib/app/routes.dart` (`RewardsRoutes.routes`, currently empty).
- **What is left:** Owner verification of `flutter run` on the Android emulator outside the automation runner (or waiver of that Done-when line).
