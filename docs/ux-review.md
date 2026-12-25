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

## Recheck, Dec 23, 2026 (all 18 web pages, after the staff screens were built)
Ran a scripted sweep over every navigation page for the four roles, at 1280 px and 390 px wide: every button, link, input, select and textarea was measured and checked for an accessible name and a label.
- Found: 60 controls under 44 px on 9 pages (form fields at 30 to 34 px, filter chips at 26 to 36 px, text buttons such as Duplicate, Mark read and Remove band at 16 to 22 px). Most were on the new Admin Settings and Roles pages.
- Fixed: a base rule in `apps/web/src/app/styles.css` gives every control a 44 px minimum height, and the filter chips on Agent Chats, Manager Escalations and Manager Reports went from 36 px to 44 px. The sweep now reports no control under 44 px on any page at either width.
- No control lacked an accessible name, and every field has a label.
- Not rechecked here: the Flutter screens (unchanged since the first pass) and colour contrast, which still uses only the Stitch tokens.

## Recheck, Dec 25, 2026 (Flutter screens)
Added Flutter accessibility guideline tests: `apps/mobile/test/a11y_guidelines_test.dart` (sign-in, register, client Home, Estimate) and a test in `apps/rewards/test/rewards_test.dart` (sign-in, Home, Status). Each screen is checked for 48 dp Android tap targets, labelled tap targets and text contrast, at normal and 130% system text.
- Found: three rows overflowed with large text (main app register "Already have an account? Sign in", Rewards "or use email and password", Rewards Status level next to the sync chip).
- Fixed: each now wraps or shrinks instead. Tap targets, labels and contrast passed on every screen checked.
- Not covered by the tests: chat, claims, policy, profile and agent screens. Policy and Profile were looked at by hand on the emulator in this pass with no issues; chat, claims and agent screens were not rechecked for accessibility.

