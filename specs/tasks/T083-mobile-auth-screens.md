# T083 Mobile sign-in and register
Status: Done. Merged to main (PR #57, Flutterby) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T3          Agent: Flutterby
Stories: A1             Needs: T081, T020
Branch: agent/T083-mobile-auth-screens
Specs to read: 06 section 4 (sign-in, register rows); 02 A1
Owns:
- `apps/mobile/lib/features/auth/**`
- `apps/mobile/test/features/auth/**`
Do not touch: anything else, especially:
- apps/rewards/**
- `packages/dart_shared/lib/theme/**`
- services/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Build both screens from the Stitch files named in spec 06.
2. Wire to auth via `dart_shared`.
3. Ask for the one-line `routes.dart` registration in the Handoff.
Done when:
- [x] Same checks as T061: generic error, countdown on block, weak password hint (widget tests).
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `lib/features/auth/`: `auth_api.dart` (POST /auth/login and /auth/register with `client: mobile`, mapped to AuthOk, AuthBadCredentials, AuthBlocked(retryAfterSeconds), AuthInvalid(fields; 409 becomes an email message), AuthUnavailable), `sign_in_screen.dart` (generic wrong-credentials message, block message and button with a ticking countdown, server-error state, loading button, "One account works on web and mobile"), `register_screen.dart` (A1 hint, terms required, inline 409, success signs in through the session), `widgets.dart` (frame, fields with show/hide, alert, button; tokens only).
- routes.dart registration (done in the same branch, as the shell is also mine): `signInBuilder = (context, session) => SignInScreen(session: session, api: HttpAuthApi(AppConfig.authBaseUrl))`.
- Checks: in apps/mobile `flutter test` (14 tests: 8 here, 6 shell) and `flutter analyze` (infos only: material.dart deprecation in Flutter 3.50).
- Left: not run on an emulator here. Staff with mustChangePassword are not sent to a change-password screen on mobile (spec 06 only states it for web). "Forgot password" is not built (A6 not approved).
