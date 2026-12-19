# T038 Policies: list, get, schedule with effective due dates, demo pay, agent view
Status: Ready. Written by Claude Dec 19, 2026 from specs/07 and docs/build-phases.md Phase 4. Start only when every task in Needs is merged to main.
Phase: 4
Tier: T2          Agent: Forge
Stories: C5, G5             Needs: T037, T015
Branch: agent/T038-policies
Specs to read: 02 C5; 03 sections 8 and 9.3; 04 policies, premium_schedule_items, reward_status_history, settings; contract tag Policies
Owns:
- `services/core-api/src/modules/policies/**`
- `services/core-api/test/policies/**`
Do not touch: anything else
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `GET /policies`, `GET /policies/{id}` for the client (own only, 404 otherwise), with agent, beneficiaries, next payment, reward status and note.
2. `GET /policies/{id}/schedule` (`from`, `limit` up to 360, `total` = term x 12): `effectiveDueDate` = due date + extension days of the status on that due date (latest history row on or before it, else Bronze; days from the `reward.rules` setting, none when `applyEffects` is false). `reasonLabel` "Based on your Rewards activity" when extended. Overdue = Upcoming and effective due date before today in Asia/Manila.
3. `POST /policies/{id}/schedule/{itemId}/pay` (demo): Upcoming to Paid with `paidAt`; Paid again is 409.
4. `GET /agent/clients/{id}/policies` for my clients only: PolicyStaff, original due dates, no reward fields.
5. Export the client policy mapper for the dashboard.
Done when:
- [ ] Schedule count equals term x 12; effective due date follows the status on the due date (+7, +14, +21).
- [ ] Overdue only when the extended date has passed and the item is unpaid.
- [ ] Agent responses contain no reward field (rewardStatus, rewardNote, reasonLabel, effectiveDueDate).
- [ ] The authorization matrix test passes.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff: (agent fills in: what changed, how to run checks, what is left)
