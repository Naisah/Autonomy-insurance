# T039 Dashboard route for Client and Agent
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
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
1. `GET /dashboard` for Client: `agentStatus` (Assigned or Waiting), `agent` with availability, `unreadMessages`; `policies`, `draftEstimates`, `openClaims` read from the core tables (empty until Phase 4 and 7 fill them); `rewardStatus` and `rewardNote` null until Phase 6.
2. For Agent: availability, client count, max clients, unread conversations, pending estimates (Sent), open claims. No reward field.
3. Manager and Admin answer 200 with their shapes' counts that exist now (zeros for tables not yet used); T047 completes them.
Done when:
- [ ] Agent counts equal the lengths of the matching lists (`GET /conversations?unreadOnly=true`, assigned clients).
- [ ] A waiting client gets `agentStatus: Waiting` and `agent: null`.
- [ ] The agent response has no reward field (checked by a test).
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
