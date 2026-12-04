# Autonomy Insurance Rewards App (`apps/rewards`)

Android-only Flutter app (Client role only) that depends on `packages/dart_shared` and talks only to `services/auth` (SSO/login) and `services/rewards-api`.

## Commands

Run from `apps/rewards`:

```bash
flutter pub get
flutter test
flutter analyze
flutter run
```

## Runtime configuration (`--dart-define`)

- `AUTH_BASE_URL` (default: `http://10.0.2.2:4001`)
- `REWARDS_API_BASE_URL` (default: `http://10.0.2.2:4003`)

Example:

```bash
flutter run \
  --dart-define=AUTH_BASE_URL=http://10.0.2.2:4001 \
  --dart-define=REWARDS_API_BASE_URL=http://10.0.2.2:4003
```
