# T081 Mobile shell: secure storage, refresh, role tabs, states
Status: Done. Merged to main (PR #57, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T2          Agent: Flutterby
Stories: A3, X2             Needs: T007, T009, T080
Branch: agent/T081-mobile-shell
Specs to read: 06 section 4; 03 sections 4 and 11
Owns:
- `apps/mobile/lib/app/**` (including `routes.dart`)
- `apps/mobile/lib/shared/**`
- `apps/mobile/test/app/**`
- Widened Dec 17 (Claude): `apps/mobile/pubspec.yaml`/`pubspec.lock` (flutter_secure_storage for step 1, dio for the auth calls), `apps/mobile/lib/main.dart` (start the shell and restore the session), and removed the T007 placeholder `test/widget_test.dart` (replaced by test/app/shell_test.dart).
Do not touch: anything else, especially:
- apps/rewards/**
- `packages/dart_shared/lib/theme/**`
- services/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Tokens in secure storage.
2. Refresh and one retry.
3. Role-based tab bar (Client, Agent only; S2).
4. Session-expired and 403 states.
Done when:
- [x] Widget test: expired session shows the session-expired state.
- [x] Widget test: tabs match the role.
Notes (owner answer on T007, Nov 28, 2026):
- Read base URLs from `AUTH_BASE_URL` and `CORE_API_BASE_URL` (`--dart-define`, defaults `http://10.0.2.2:4001` and `http://10.0.2.2:4002`), as T007 set up in `apps/mobile/lib/app/app_config.dart`. Register the shell's routes in `apps/mobile/lib/app/routes.dart`.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `lib/shared/session.dart` (SessionController: restore from storage, signIn, signOut, `authorized(call)` that refreshes once with the stored refresh token, retries once, then clears storage and shows expired; HttpAuthGateway over Dio for /auth/refresh, /auth/me, /auth/logout; enum `AppRole`, named so it does not clash with the generated `Role`). `lib/shared/secure_token_storage.dart` (TokenStorage over flutter_secure_storage). `lib/shared/states.dart` (StateView, SessionExpiredView, ForbiddenView). `lib/app/shell.dart` + `tabs.dart` (loading, sign-in, expired, web-only 403 for Manager and Admin per S2, bottom tabs per role, waiting-for-agent banner). `lib/app/routes.dart` gives features two hooks: `MobileRoutes.signInBuilder` and `MobileRoutes.tabs['client/Home']`.
- Checks: Flutter 3.50.3. In apps/mobile `flutter test` (6 widget tests) and `flutter analyze` (no errors or warnings).
- Left: not launched on an emulator here (no Android emulator in the build container). Biometric unlock (A5) is a later task. Unbuilt tabs show "Coming soon".
