# T039 Dashboard route for Client and Agent
Status: Done. Merged to main (PR #58, Forge) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 3
Tier: T2          Agent: Forge
Stories: F1, F4             Needs: T033
Branch: agent/T039-dashboard
Specs to read: 02 F1 and F4; contract operation getDashboard and schemas ClientDashboard, AgentDashboardStaff
Owns:
- `services/core-api/src/modules/dashboard/**`
- `services/core-api/test/dashboard/**`
Do not touch: anything else, especially other core-api modules, prisma/**, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `GET /dashboard` for Client: `agentStatus` (Assigned or Waiting), `agent` with availability, `unreadMessages`; `policies`, `draftEstimates`, `openClaims` empty until their own tasks add the client serializers (T038, T036, T040); `rewardStatus` and `rewardNote` null until Phase 6.
2. For Agent: availability, client count, max clients, unread conversations, pending estimates (Sent), open claims. No reward field.
3. Manager and Admin answer 200 with their shapes' counts that exist now (zeros for tables not yet used); T047 completes them.
Done when:
- [x] Agent counts equal the lengths of the matching lists (`GET /conversations?unreadOnly=true`, assigned clients).
- [x] A waiting client gets `agentStatus: Waiting` and `agent: null`.
- [x] The agent response has no reward field (checked by a test).
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- Changed: `src/modules/dashboard/routes.ts` (one route, four shapes). Client: `agentStatus`, `agent` with availability, `unreadMessages` from the chat service. Agent: availability, client count, max clients, unread conversations (the same query as `GET /conversations?unreadOnly=true`), pending estimates (Sent), open claims (Submitted, UnderReview, NeedsInfo). Manager: own team's agents with the same counts, open escalations, waiting clients, unread notifications. Admin: counts only (users by role, waiting clients, conversations, messages in the last 7 days, estimates and claims by status). `test/dashboard/` (7 tests).
- The client's `policies`, `nextPayment`, `draftEstimates`, `openClaims`, `rewardStatus` and `rewardNote` stay empty or null here. Their own tasks own the client serializers (T038, T036, T040, T044) and should fill them in.
- Checks: in services/core-api `npx vitest run` (69 tests) and `npx tsc --noEmit -p .`.
- Left: T047 may move the Manager and Admin shapes into `dashboard-staff`.
