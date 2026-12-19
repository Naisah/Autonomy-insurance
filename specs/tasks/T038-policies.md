# T038 Policies: list, get, schedule with effective due dates, demo pay, agent view
Status: Done. Merged to main (PR #62, Forge) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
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
- [x] Schedule count equals term x 12; effective due date follows the status on the due date (+7, +14, +21).
- [x] Overdue only when the extended date has passed and the item is unpaid.
- [x] Agent responses contain no reward field (rewardStatus, rewardNote, reasonLabel, effectiveDueDate).
- [x] The authorization matrix test passes.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `services/core-api/src/modules/policies/`: `GET /policies`, `GET /policies/{id}`, `GET /policies/{id}/schedule` (`from`, `limit` up to 360, `total` = term x 12), `POST /policies/{id}/schedule/{itemId}/pay` (demo; Paid twice is 409), `GET /agent/clients/{id}/policies` (my clients only; PolicyStaff with original dates).
- Effective due date = due date + extension days of the status on that due date (latest `reward_status_history` row saved on or before the date in Asia/Manila, else Bronze); days come from the `reward.rules` setting (defaults 0/7/14/21) and are 0 when `applyEffects` is false. `reasonLabel` and the policy's `rewardNote` ("Due date extended by N days. Based on your Rewards activity.", for the next unpaid premium) are client-only. Overdue = Upcoming and the effective date is before today in Manila.
- Owns widened: `services/core-api/src/modules/dashboard/routes.ts` now fills the client dashboard's `policies`, `nextPayment`, `draftEstimates` (latest 3 not approved), `rewardStatus` and `rewardNote` from the T036 and T038 mappers, as its comment planned.
- Checks: `npx vitest run` in services/core-api (12 files, 98 tests; 9 new) and `npx tsc --noEmit -p .`.
