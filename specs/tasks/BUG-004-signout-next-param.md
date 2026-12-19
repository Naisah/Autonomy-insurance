# BUG-004 Signing out preserves previous role route in ?next=, causing next user of another role to hit 403
Status: Ready. Turned by Atlas on Dec 20, 2026 from Scout's major bug draft BUG-2026-12-19-2 (PR #61, QA report docs/qa/2026-12-19.md). Re-checked on main eab04d3: still present.
Phase: 2
Tier: T2          Agent: Pixel
Stories: A1, A3             Needs: T060 (merged), T061 (merged)
Branch: agent/BUG-004-signout-next-param
Specs to read: 02 A1, A3; 06 section 2 (`Auth guard`, `403`) and section 3 (`web/client-login`)
Owns:
- `apps/web/src/app/**`
- `apps/web/src/shared/session/**`
- `apps/web/src/features/auth/**`
Do not touch: anything else, especially `services/**`, `packages/**`, `apps/web/src/theme/**`, `openapi.yaml`, `prisma/schema.prisma`, `docs/**`, `specs/**` (except this task file's Status, Questions and Handoff).

Problem:
When a signed-in user clicks **Sign out** in `AppShell`, the session flips to `signed-out` while the browser is still on their role route (for example `/client` or `/client/claims`), so the route guard immediately redirects to `/login?next=%2Fclient%2Fclaims`. When another user with a different role (Agent, Manager, or Admin) then signs in on that screen, `LoginPage` follows `?next=` unconditionally and dumps the newly signed-in user straight onto the `403 — You don't have access to this page` screen instead of their own dashboard.

Steps to reproduce:
1. Sign in as a Client (`elena.rostova@autonomy.test`) and stay on `/client` or navigate to `/client/claims`.
2. Click **Sign out** in the top navigation bar; observe URL becomes `/login?next=%2Fclient` (or `/login?next=%2Fclient%2Fclaims`).
3. Sign in on that page as an Admin (`admin@autonomy.test`) or Agent.

Expected (spec 02 A1, A3):
- Clicking **Sign out** ends the session and navigates cleanly to `/login` (without carrying the previous user's path in `?next=`).
- Even when `?next=` is present in the URL, if the signed-in user's role cannot access that path, login falls back to the signed-in user's own role home (`ROLE_HOME[user.role]`) instead of immediately showing a 403 page.

Actual:
Signing out leaves `?next=%2Fclient` in the URL, and signing in as Admin immediately navigates to `/client` and displays `403 — You don't have access to this page`.

Steps:
1. Update `signOut` (in `SessionContext` / `AppShell`) to navigate cleanly to `/login` (replace) rather than letting the route guard append `?next=` for the previous user's route.
2. In `LoginPage`, ignore `?next=` when `roleForPath(target)` does not match the signed-in user's role, falling back to `ROLE_HOME[user.role]`.
3. Add unit/Playwright tests for: (a) sign-out lands on `/login` without `?next=`, (b) Client sign-out followed by Admin sign-in lands on `/admin`, and (c) `/login?next=/admin` followed by Client sign-in lands on `/client` (while `/login?next=/client/claims` for a Client still redirects to `/client/claims`).

Done when:
- Clicking **Sign out** from any authenticated page navigates to `/login` with no `?next=` query parameter.
- Signing out as one role and signing in as a different role lands on the new role's home page (never a 403).
- Valid same-role `?next=` deep links (for example `/login?next=%2Fclient%2Fclaims` when a Client signs in) still work.
- `npm test` and `npx playwright test` in `apps/web` pass.

Note (Atlas): BUG-003, BUG-004 and BUG-005 all edit `apps/web/src/app/**`. Pixel does them one at a time in that order, each branched from the latest main, so the PRs do not conflict.

Questions: (none)
Handoff: (to be filled by the assigned agent)
