# T061 Web landing, login and register
Status: Done. Merged to main (PR #56, built by Claude for Forge/Pixel) Dec 17, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T2          Agent: Pixel
Stories: A1             Needs: T060, T020
Branch: agent/T061-web-auth-screens
Specs to read: 06 section 3 (landing, login, register rows); 02 A1; contract tag auth
Owns:
- `apps/web/src/features/landing/**`
- `apps/web/src/features/auth/**`
- Widened Dec 17 (Claude): removed the T006 placeholder `apps/web/src/features/example/` (it held `/`, which the landing page now owns) and updated `apps/web/e2e/smoke.spec.ts` to the landing page.
Do not touch: anything else, especially:
- other web features
- `apps/web/src/theme/**`
- services/**, packages/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Build the three screens from the Stitch files named in spec 06.
2. Wire to auth through the generated client.
3. Lockout message with countdown from `retryAfterSeconds`; weak password hint.
Done when:
- [x] Wrong credentials show the generic message.
- [x] Block message shows a countdown.
- [x] Weak password shows the hint.
- [x] Loading, error and empty states exist.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `features/landing` (`/`, from web/landing with only spec-backed claims: no step discount, press logos or testimonials; FAQ doubles as the AI knowledge seed). `features/auth`: `/login` (generic "Email or password is incorrect", 429 ACCOUNT_BLOCKED countdown from retryAfterSeconds that also disables the button, server-error state, loading button, `?next=` only for local paths, mustChangePassword goes to `/change-password`), `/register` (client-side A1 password rule with the same hint text as auth, terms required, 409 inline on email, server field errors, success signs in, toasts and opens /client), `/change-password` (temporary-password flow). Split layout and fields follow design/stitch/web/client-login.html and client-register.html with tokens only.
- Checks: in apps/web `npm test` (26 unit tests, 9 for these screens), `npm run build`, `npx playwright test` (5 tests).
- Left: "Remember me" and "Forgot password" from the Stitch screen are not built (A6 is Could and not approved). Calls to auth need CORS (now added, see T060 Handoff).
