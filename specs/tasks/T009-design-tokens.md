# T009 Design tokens for web and Flutter
Status: In review. Web part merged (PR #56, Dec 17, 2026); the Flutter widget test for the sample component is in PR #57. Done when #57 merges and `flutter test` passes in packages/dart_shared.
Phase: 1
Tier: T3          Agent: Pixel
Stories: X5, X7             Needs: T006, T007
Branch: agent/T009-design-tokens
Specs to read: design/README.md; design/design-system.md; 06 section 2
Owns:
- `apps/web/src/theme/**`
- `packages/dart_shared/lib/theme/**`
- `apps/web/tailwind.config.ts` (register the theme only)
Do not touch: anything else, especially:
- everything else in apps/ and packages/
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Tailwind theme from design/README.md (colors, type, radius, spacing).
2. Flutter `ThemeData` with the same values in `packages/dart_shared/lib/theme/`.
3. One sample component per platform using only tokens.
Done when:
- [x] Token values match design/README.md (a test compares the two token files to one source list).
- [ ] One sample component renders on web and in Flutter.
- [x] No hard-coded color outside the theme folders.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
- Answered Dec 5, 2026 (from draft PR #51): yes, T009 owns `apps/web/tailwind.config.ts` to register the web theme with Tailwind. Change only the theme registration; leave `content` and plugins as they are.
Handoff:
- Changed: `apps/web/src/theme/design-tokens.json` is the one source list (copied from the Stitch exports' Tailwind config: 31 colors, radius, spacing, fonts, 17 text styles, motion). `tokens.ts` turns it into `tailwindTheme`, registered in `apps/web/tailwind.config.ts` (so classes like `bg-primary`, `text-headline-md`, `rounded`, `p-gutter-lg`, `duration-state-change` work). `fonts.css` loads Hanken Grotesk, DM Sans and DM Mono (the app shell imports it). `TokenSample.tsx` is the web sample. Flutter: `packages/dart_shared/lib/theme/tokens.dart` (AppColors, AppRadius, AppSpacing, AppFonts, AppMotion, AppText) and `theme.dart` (`autonomyTheme()` and `TokenSampleCard`).
- Checks: in apps/web `npm test` (tokens.test.ts compares design-tokens.json with the Tailwind theme and with tokens.dart line by line, and scans apps/web/src, apps/mobile/lib and packages/dart_shared/lib for color literals outside theme folders) and `npm run build` both pass.
- Left: "One sample component renders on web and in Flutter" is only half checked: the web sample builds; the Flutter sample was not compiled because there is no Flutter SDK here. Run `flutter analyze` in packages/dart_shared on a machine with Flutter. Apps must bundle the three font families in their pubspec.
