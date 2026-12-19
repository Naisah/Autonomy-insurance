# T008 Scaffold apps/rewards
Status: Done (PR pending review). Emulator launch verified by Claude Dec 19, 2026.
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
- [x] App launches on the Android emulator.
Notes (owner answer on T007, Nov 28, 2026):
- Android `applicationId`: `com.autonomyinsurance.rewards`.
- Base URLs come from `--dart-define`: `AUTH_BASE_URL` (default `http://10.0.2.2:4001`), the same name as apps/mobile. For rewards-api use `REWARDS_API_BASE_URL` (default `http://10.0.2.2:4003`, the `PORT` in `services/rewards-api/.env.example`), following the same pattern.
Questions:
1. **Resolved Dec 19, 2026:** the emulator now starts on the host (Medium_Phone_API_37.0 as emulator-5554). `flutter build apk --debug`, `adb install` and a launch of `com.autonomyinsurance.rewards` worked; the placeholder home screen shows "Autonomy Rewards" and "Simulated for this course demo". Original question: After Android SDK licenses were accepted, `flutter doctor -v` reports the Android toolchain green (SDK 37.0.0). On Dec 5, `flutter emulators --launch Medium_Phone_API_37.0` did not produce a usable device; `adb devices -l` showed `emulator-5554 offline`, and after restarting the ADB server, no device appeared. `adb wait-for-device` did not return within 60 seconds. `flutter build apk --debug` remained at `Running Gradle task 'assembleDebug'...` for about two minutes and was interrupted. I could not verify app launch. Can the owner start the AVD successfully in a host terminal or otherwise resolve the emulator availability issue?
Handoff:
- **What changed:** Created the Android-only Flutter scaffold in `apps/rewards` with `applicationId` `com.autonomyinsurance.rewards`, local path dependency on `packages/dart_shared`, `lib/app/app_config.dart` (`AUTH_BASE_URL` default `http://10.0.2.2:4001`, `REWARDS_API_BASE_URL` default `http://10.0.2.2:4003`), `lib/app/routes.dart` (`RewardsRoutes`), placeholder home screen showing `"Autonomy Rewards"` and `"Simulated for this course demo"`, `README.md` with run/test commands, and `test/widget_test.dart` (3 tests). Added `!/lib/` to `apps/rewards/.gitignore` to override the repo root's Python `lib/` ignore rule (matching `apps/mobile/.gitignore`). No external dependencies were added beyond Flutter SDK and `packages/dart_shared`.
- **Checks run:** `D:\flutter\bin\flutter.bat pub get`, `D:\flutter\bin\flutter.bat test` (3/3 passed), and `D:\flutter\bin\flutter.bat analyze` (exit 0; 1 info note matching `apps/mobile` for `package:flutter/material.dart`).
- **Emulator check (verified Dec 19, 2026):** Host run reported on the PR by the owner's account, run from `apps/rewards`: `flutter test` gave 3/3 passing; `flutter build apk --debug` built the APK; `adb install` put it on emulator-5554 (Medium_Phone_API_37.0); launching `com.autonomyinsurance.rewards` showed the placeholder home with "Autonomy Rewards" and "Simulated for this course demo". The Dec 5 failure (offline AVD, hung `assembleDebug`) is resolved. Raw adb output was not saved and the review runner cannot start an emulator, so a reviewer with an emulator may re-run these commands to confirm.
- **Route handoff:** Later Rewards shell/screen tasks should register routes in `apps/rewards/lib/app/routes.dart` (`RewardsRoutes.routes`, currently empty).
- **What is left:** Nothing. The emulator launch was verified on Dec 19, 2026.
