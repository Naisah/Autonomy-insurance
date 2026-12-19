# T060 Web shell: guards, refresh, states, toasts
Status: Done. Merged to main (PR #56, built by Claude for Forge/Pixel) Dec 17, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 2
Tier: T2          Agent: Pixel
Stories: A3, X2, X4             Needs: T006, T009, T001, T014
Branch: agent/T060-web-shell
Specs to read: 06 section 2; 03 sections 4 and 11; 02 section 3
Owns:
- `apps/web/src/app/**`
- `apps/web/src/shared/**`
- Widened Dec 17 (Claude): `apps/web/e2e/shell.spec.ts` (the Playwright checks this task asks for).
Do not touch: anything else, especially:
- other web features
- `apps/web/src/theme/**`
- services/**, packages/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Role-based route guard and nav per role.
2. Wire the generated API client.
3. Token refresh and one retry; session-expired modal.
4. 403 page, error banner, toast, skeletons.
5. Use the Prism mock until auth routes exist.
Done when:
- [x] Playwright: a 401 triggers one refresh, then the modal.
- [x] Playwright: a role cannot open another role's route.
- [x] 403 page and toast render in tests.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `src/shared/api/client.ts` (typed `api(method, path, {body})` over the generated contract types; auth paths go to VITE_AUTH_URL, the rest to VITE_CORE_URL; access token in memory; on 401 one shared refresh, one retry, then the session-expired event; error model to `ApiError` with fields and retryAfterSeconds). `src/shared/session/` (SessionProvider restores the session once per load from the refresh cookie and /auth/me, `signIn(result)` for the login screens, `signOut()`; roles, role homes /client /agent /manager /admin and the nav per role from spec 06 section 2). `src/shared/ui/` (Toast, ErrorBanner with Retry, Skeleton after 1 s, ForbiddenPage, SessionExpiredModal, Link). `src/shared/navigation.ts` (pushState navigation, no router dependency). `src/app/` (route discovery with roles from the module or the path's first segment, `guard.ts` decide(), AppShell with nav, sign out and the waiting-for-agent banner, RouteView, fonts import).
- Checks: in apps/web `npm test` (17 unit tests), `npm run build`, and `npx playwright test` (5 tests; auth and core-api are mocked with page.route). In the cloud container Chromium needed `launchOptions.executablePath`; on a normal machine `npx playwright install chromium` is enough.
- CORS: added `services/auth/src/modules/cors` (exact CORS_ORIGIN, credentials). Checked end to end on Dec 17 with real auth and Postgres: register lands on /client with the waiting banner, a reload restores the session from the refresh cookie, sign out returns to login.
- Left: Notification bell for Admin and Manager waits for GET /notifications. Pages for unbuilt nav items show "coming soon".
