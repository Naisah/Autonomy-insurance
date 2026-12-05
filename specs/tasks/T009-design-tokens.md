# T009 Design tokens for web and Flutter
Status: Blocked. Specs 00 to 07 Approved Nov 26, 2026 (PR #2). Start only when PR #2 and every task in Needs are merged to main.
Phase: 1
Tier: T3          Agent: Pixel
Stories: X5, X7             Needs: T006, T007
Branch: agent/T009-design-tokens
Specs to read: design/README.md; design/design-system.md; 06 section 2
Owns:
- `apps/web/src/theme/**`
- `packages/dart_shared/lib/theme/**`
Do not touch: anything else, especially:
- everything else in apps/ and packages/
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Tailwind theme from design/README.md (colors, type, radius, spacing).
2. Flutter `ThemeData` with the same values in `packages/dart_shared/lib/theme/`.
3. One sample component per platform using only tokens.
Done when:
- [ ] Token values match design/README.md (a test compares the two token files to one source list).
- [ ] One sample component renders on web and in Flutter.
- [ ] No hard-coded color outside the theme folders.
Questions:
- Open: May this task own `apps/web/tailwind.config.ts` so the web theme can be registered with Tailwind, or should Atlas add that path to a follow-up task? The current Owns list allows only `apps/web/src/theme/**`, so changing the Tailwind config would exceed the file boundary and the theme cannot be applied to Tailwind utilities without that registration.
Handoff: Blocked before implementation because Tailwind registration requires editing a file outside Owns. Inspected design/README.md, design/design-system.md and specs/06-screen-specs.md section 2. No implementation checks run. Awaiting Atlas to answer the scope question and return the task to Ready.
