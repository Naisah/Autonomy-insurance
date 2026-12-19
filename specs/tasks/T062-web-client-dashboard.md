# T062 Web client dashboard
Status: Done. Merged to main (PR #58, Pixel) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 3
Tier: T2          Agent: Pixel
Stories: F4             Needs: T060, T039
Branch: agent/T062-web-client-dashboard
Specs to read: 02 F4; 06 web/client-dashboard and the states table; design/stitch/web client dashboard; design/design-system.md
Owns:
- `apps/web/src/features/client-dashboard/**`
Do not touch: anything else, especially `apps/web/src/app/**`, `apps/web/src/shared/**`, `apps/web/src/theme/**`, services/**, packages/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Route `/client` reads `GET /dashboard` with the shared API client.
2. Cards: active policy summary, assigned agent with a Chat action, unread messages, latest estimates, open claims.
3. Empty states: no policy (points to Estimate), no estimates. Waiting state "You're waiting for an agent" when `agentStatus` is Waiting (the shell shows the banner).
4. Loading skeleton and error banner from shared/ui.
Done when:
- [x] Unit tests cover the empty states and the waiting banner.
- [x] `npm test` and `npm run build` pass in apps/web.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `apps/web/src/features/client-dashboard/` (route `/client`; ClientDashboardPage with agent card and Chat action, unread messages, policy summary, latest estimates, open claims, empty states that point to Estimate, skeleton and error banner with Retry; 5 unit tests).
- The shell (T060) already shows the waiting banner on every client page, so this page shows the waiting state in the agent card instead of a second banner.
- Checks: in apps/web `npx vitest run` (31 tests), `npx tsc -b` and `npx vite build`.
- Left: the policy, estimate and claim cards fill in once the API returns them (T036, T038, T040).
