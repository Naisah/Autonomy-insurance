# T068 Web agent desk part 1: clients, chat panel, unread, search, availability
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 3. Start only when every task in Needs is merged to main.
Phase: 3
Tier: T2          Agent: Pixel
Stories: B2, F1, A4             Needs: T060, T034, T027, T039
Branch: agent/T068-web-agent-desk
Specs to read: 02 B2, F1, A4; 06 web/agent-dashboard; contract getDashboard, listConversations, setMyAvailability
Owns:
- `apps/web/src/features/agent-clients/**`
Do not touch: anything else (reuse `apps/web/src/features/chat-core/**` from T063 without editing it), services/**, packages/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Route `/agent`: counts from `GET /dashboard` (clients, unread, pending estimates).
2. Client list from `GET /conversations` with last message, time and unread badge; search by name; unread-only filter.
3. Selecting a client opens the chat panel (chat-core); unread clears on open.
4. Available/Away toggle with `PUT /me/availability` and a toast.
5. No reward element anywhere.
Done when:
- [ ] Unit tests: counts match the list; search filters; toggle calls the route.
- [ ] `npm test` and `npm run build` pass.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
