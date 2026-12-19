# T037 Agent estimate review: pending list, approve into a policy, request changes
Status: Done. Merged to main (PR #62, Forge) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 4
Tier: T1          Agent: Forge
Stories: C4, C5             Needs: T036
Branch: agent/T037-estimate-review
Specs to read: 02 C4; 03 section 8; 04 estimates, policies, premium_schedule_items; contract tag Estimates (agent routes)
Owns:
- `services/core-api/src/modules/estimate-review/**`
- `services/core-api/test/estimate-review/**`
Do not touch: anything else (reuse the T036 exports without editing them)
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `GET /agent/estimates` (default status Sent) and `GET /agent/estimates/{id}`: only estimates of clients whose agent is me; others 404. Staff DTO, no reward fields.
2. `POST /agent/estimates/{id}/approve`: one transaction recomputes the premium, sets Approved, creates one Active policy (next `INS-` number, product "<term>-Year Term Life", start date the first day of the next month in Asia/Manila) and term x 12 schedule items due on the first of each month from the start date. Approving again returns the same policy (unique `estimate_id`). Only Sent can be approved; other states 409.
3. `POST /agent/estimates/{id}/request-changes` with a 1 to 500 character note: Sent to ChangesRequested, note saved.
4. Tell the client in chat: a System message "Your estimate was approved. Policy INS-xxxx." or "Your agent asked for changes to your estimate." (the note stays on the estimate).
Done when:
- [x] Approving twice returns the same policy, also when two approvals race.
- [x] Schedule count equals term x 12; a policy exists only from an approved estimate.
- [x] Request changes without a note is 400; the client sees the note on the estimate.
- [x] Another agent's client gives 404; the authorization matrix test passes.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `services/core-api/src/modules/estimate-review/`: `GET /agent/estimates` (default Sent; only my clients; Drafts never shown), `GET /agent/estimates/{id}`, `POST .../approve`, `POST .../request-changes` (1 to 500 character note). Staff DTO only, no reward fields.
- Approve is one transaction: a status-guarded update locks the row, so a racing approval waits and then returns the same policy; the policy gets the next `INS-` number (from 4829; a clash between two estimates retries), product "<term>-Year Term Life", start date the first of next month in Asia/Manila, and term x 12 items due on the first of each month. The premium is recomputed at approval.
- The client is told in chat with a System message (approved with the policy number, or changes requested); the note stays on the estimate.
- Exports `toPolicyStaffDto` for T038.
- Checks: `npx vitest run` in services/core-api (11 files, 89 tests; 8 new, including 4 racing approvals and two estimates approved at once) and `npx tsc --noEmit -p .`.
