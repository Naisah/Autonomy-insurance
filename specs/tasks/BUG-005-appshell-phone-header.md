# BUG-005 AppShell header collapses into a broken 313px-tall layout at 375px–390px phone widths
Status: Ready. Turned by Atlas on Dec 20, 2026 from Scout's major bug draft BUG-2026-12-19-3 (PR #61, QA report docs/qa/2026-12-19.md). Re-checked on main eab04d3: still present.
Phase: 2
Tier: T2          Agent: Pixel
Stories: X5, A3             Needs: T060 (merged)
Branch: agent/BUG-005-appshell-phone-header
Specs to read: 02 section 3 (X5); 06 section 2 (`Nav by role`, `Touch and focus`); `design/design-system.md`
Owns:
- `apps/web/src/app/**`
Do not touch: anything else, especially `apps/web/src/features/**`, `apps/web/src/theme/**`, `services/**`, `packages/**`, `openapi.yaml`, `prisma/schema.prisma`, `docs/**`, `specs/**` (except this task file's Status, Questions and Handoff).

Problem:
On phone widths (`375×812` and `390×844`), the authenticated `AppShell` top header (`apps/web/src/app/AppShell.tsx`) lays out the brand wordmark, `<nav className="flex flex-1 flex-wrap">`, user name, and **Sign out** button in a single wrapping flex row. Because `<nav>` takes `flex-1` between the brand and user name, it shrinks horizontally and wraps its links into a tall single-column vertical list down the center while "Autonomy" and the user name float vertically centered beside it and **Sign out** wraps onto a separate bottom-left row. The resulting header is 313px tall across Client, Agent, Manager, and Admin views.

Steps to reproduce:
1. Open the web app at `375×812` or `390×844` viewport width.
2. Sign in as Client (`elena.rostova@autonomy.test`), Agent, Manager, or Admin.
3. Observe the top `<header>` on `/client`, `/agent`, `/manager`, or `/admin`.

Expected (spec 02 X5; spec 06 section 2):
Authenticated screens are clean and readable at 390px (and 375px) wide, with a compact responsive top bar (for example, brand + user/sign-out on row 1 and horizontally wrapped/scrollable role nav links on row 2, or a mobile menu toggle) where all interactive elements remain at least 44px tall and nothing collapses into an awkward centered vertical stack.

Actual:
The header expands to 313px tall (236px tall `<nav>` column sandwiched between vertically centered brand and user name, with **Sign out** orphaned below on the left).

Steps:
1. Restructure the `AppShell` header layout for small viewports (e.g., separate top row for brand + user/sign-out and full-width horizontal nav row below on `< md`, reverting to a single row on `md+`) using existing design tokens only.
2. Verify all 4 roles (Client, Agent, Manager, Admin) have no horizontal overflow, clean visual alignment, and >= 44px touch targets at `375×812`, `390×844`, and `1440×900`.
3. Add a Playwright viewport check (390px) verifying the header stays compact and readable without vertical single-column collapse.

Done when:
- At `375×812` and `390×844`, the `AppShell` header renders cleanly across Client, Agent, Manager, and Admin shells (compact height, horizontal nav links or mobile menu, zero horizontal overflow, >= 44px touch targets).
- At `1440×900`, the desktop single-row header layout remains clean.
- `npm test` and `npx playwright test` in `apps/web` pass.

Note (Atlas): BUG-003, BUG-004 and BUG-005 all edit `apps/web/src/app/**`. Pixel does them one at a time in that order, each branched from the latest main, so the PRs do not conflict.

Questions: (none)
Handoff: (to be filled by the assigned agent)
