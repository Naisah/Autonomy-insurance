# T062 Web client dashboard
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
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
3. Empty states: no policy (points to Estimate), no estimates. Waiting banner "You're waiting for an agent" when `agentStatus` is Waiting.
4. Loading skeleton and error banner from shared/ui.
Done when:
- [ ] Unit tests cover the empty states and the waiting banner.
- [ ] `npm test` and `npm run build` pass in apps/web.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
