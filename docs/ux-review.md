# UI/UX Review Checklist (`T112`)

Date: 2026-12-20
Applies to: `apps/web`, `apps/mobile`, `apps/rewards`

## Checklist

- [x] **Design tokens only**: `apps/web/src/theme/tokens.test.ts` passes (no hard-coded hex colors outside theme folders); Flutter apps use `package:dart_shared/theme/theme.dart` (`AppColors`, `AppText`, `AppSpacing`, `AppRadius`).
- [x] **Touch targets (>= 44px)**: Web interactive buttons and navigation links use `min-h-[44px]`; Flutter uses Material 3 `FilledButton`, `OutlinedButton`, `IconButton`, and `NavigationBar`.
- [x] **Contrast & typography**: Light surface (`AppColors.surface` / `bg-surface`) with `on-surface-strong` and `primary` tokens from Stitch exports.
- [x] **Thumb-zone composer on mobile**: `ChatView` and `AiChatScreen` place the message composer in a bottom `SafeArea` above the keyboard.
- [x] **Explicit states on every screen**:
  - Loading (`Skeleton` on web, `CircularProgressIndicator` on Flutter)
  - Error (`ErrorBanner` with Retry on web, `StateView` with `Try again` on Flutter)
  - Empty states with clear next actions
  - Waiting client state (`"You're waiting for an agent"`) disables agent chat and estimate send, while keeping AI assistant and estimate drafting enabled
- [x] **Simulation disclosures**: Payment (`Mark as paid (demo)`), Rewards (`Simulated for this course demo`), and Demo actions (`Generate sample steps`, `Close period now`) are explicitly labeled.
