# T009 Design tokens for web and Flutter
Status: Ready. Specs 00 to 07 Approved Nov 26, 2026 (PR #2). Start only when PR #2 and every task in Needs are merged to main.
Phase: 1
Tier: T3          Agent: Pixel
Stories: X5, X7             Needs: T006, T007
Branch: agent/T009-design-tokens
Specs to read: design/README.md; design/design-system.md; 06 section 2
Owns:
- `apps/web/src/theme/**`
- `apps/web/tailwind.config.ts` (only `theme.extend`: import the tokens from `src/theme` and register them; leave `content` and `plugins` as they are)
- `packages/dart_shared/lib/theme/**`
Do not touch: anything else, especially:
- everything else in apps/ and packages/
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Tailwind theme from design/README.md (colors, type, radius, spacing) in `apps/web/src/theme/`, registered under `theme.extend` in `apps/web/tailwind.config.ts`.
2. Flutter `ThemeData` with the same values in `packages/dart_shared/lib/theme/`.
3. One sample component per platform using only tokens.
Done when:
- [ ] Token values match design/README.md (a test compares the two token files to one source list).
- [ ] One sample component renders on web and in Flutter.
- [ ] No hard-coded color outside the theme folders.
Questions:
- Answered (Atlas, Dec 5, 2026): May this task own `apps/web/tailwind.config.ts` so the web theme can be registered with Tailwind? **Yes.** Registering the tokens is part of step 1, and no other task owns that file. Owns now lists it, limited to `theme.extend` (import from `src/theme`). Keep `content` and `plugins` unchanged. Return to Ready. (Question raised in PR #51.)
Handoff: (agent fills in: what changed, how to run checks, what is left)
