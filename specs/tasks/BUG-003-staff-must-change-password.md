# BUG-003 Staff with mustChangePassword can bypass /change-password and access role routes
Status: Ready. Turned by Atlas on Dec 20, 2026 from Scout's major bug draft BUG-2026-12-19-1 (PR #61, QA report docs/qa/2026-12-19.md). Re-checked on main eab04d3: still present.
Phase: 2
Tier: T2          Agent: Pixel
Stories: A4, A1             Needs: T060 (merged), T061 (merged)
Branch: agent/BUG-003-staff-must-change-password
Specs to read: 02 A4; 06 section 2 and section 3 (`web/client-login`)
Owns:
- `apps/web/src/app/**`
- `apps/web/src/features/auth/**`
Do not touch: anything else, especially `services/**`, `packages/**`, `apps/web/src/theme/**`, `openapi.yaml`, `prisma/schema.prisma`, `docs/**`, `specs/**` (except this task file's Status, Questions and Handoff).

Problem:
When a newly created staff user (`mustChangePassword: true`) signs in at `/login`, the app redirects them to `/change-password`, but:
1. `/change-password` renders inside the authenticated `AppShell` header showing the full role navigation (`Clients`, `Estimates`, `Chats`, `Claims` for an Agent).
2. Clicking any nav link or navigating directly to `/agent`, `/manager`, or `/admin` (including after a full page reload) opens that role route without requiring the temporary password to be changed.
3. Nesting the full-bleed split `AuthLayout` inside `AppShell`'s padded container squeezes the dark brand panel so its decorative pixel-mosaic overlaps the "Autonomy Insurance" wordmark even at `1440×900` desktop.

Steps to reproduce:
1. As Admin, create a staff account (Agent or Manager) with a temporary password (`mustChangePassword: true`).
2. Sign in at `/login` with that staff account's temporary password; observe redirect to `/change-password` rendered inside `AppShell`.
3. Click `Clients` in the top navigation bar (or navigate directly to `/agent` and reload the page).

Expected (spec 02 A4; spec 06 section 3 `web/client-login`):
New staff accounts with a temporary password must change it at first login before accessing role pages. Any attempt to visit another authenticated route while `user.mustChangePassword === true` redirects back to `/change-password`, and `/change-password` renders outside the role navigation shell (full-bleed `AuthLayout`, with only a Sign out action if needed).

Actual:
Clicking `Clients` or navigating to `/agent` (even after reloading) opens `/agent` while `mustChangePassword` is still `true`, bypassing the mandatory first-login password change.

Steps:
1. Enforce `session.user.mustChangePassword` in `apps/web/src/app/guard.ts` so every signed-in route other than `/change-password` redirects to `/change-password` until the password has been changed (and clear `mustChangePassword` in session state once `POST /auth/change-password` succeeds).
2. Render `/change-password` without the full role `AppShell` navigation frame (preserving full-bleed `AuthLayout` and offering a Sign out option).
3. Add unit and Playwright tests covering the bypass attempt (both SPA navigation and full reload) and successful unlock after changing the password.

Done when:
- A signed-in staff user with `mustChangePassword: true` navigating to `/agent`, `/manager`, `/admin`, or reloading those URLs is redirected to `/change-password`.
- `/change-password` does not display the role navigation bar and renders cleanly at `1440×900` and `390×844` without overlapping the brand mark.
- After submitting a valid new password, the user lands on their role home and can access role routes normally.
- `npm test` and `npx playwright test` in `apps/web` pass.

Note (Atlas): BUG-003, BUG-004 and BUG-005 all edit `apps/web/src/app/**`. Pixel does them one at a time in that order, each branched from the latest main, so the PRs do not conflict.
Note (Atlas): This is the web side only. Whether core-api must also refuse staff tokens while mustChangePassword is true is open under "Needs the team lead" on docs/orca/board.md; do not touch services/** here.


Questions: (none)
Handoff: (to be filled by the assigned agent)
