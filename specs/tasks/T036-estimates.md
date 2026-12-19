# T036 Estimates: list, create, preview, get, edit, duplicate, send
Status: Done. Merged to main (PR #62, Forge) 2026-12-19. Marked Done by Atlas Dec 19, 2026.
Phase: 4
Tier: T2          Agent: Forge
Stories: C1, C2, C3, C4             Needs: T032, T002, T014
Branch: agent/T036-estimates
Specs to read: 02 C1 to C4 and section 6; 03 section 8; 04 estimates, settings; contract tag Estimates (client routes)
Owns:
- `services/core-api/src/modules/estimates/**`
- `services/core-api/test/estimates/**`
Do not touch: anything else, especially the access module, other modules, `services/core-api/prisma/**`, other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. Premium function in the module: integer centavos, round half up, the same rule as `packages/contracts/src/premium.ts`; breakdown `base`, `ageAdjustment`, `termAdjustment`, `monthlyPremium` (they add up exactly), `formulaVersion` v1. No discount line (D1).
2. `POST /estimates/preview` computes without saving; `POST /estimates` saves a Draft (works while waiting); `GET /estimates` (own only, status filter, cursor), `GET /estimates/{id}` (another client's is 404).
3. `PATCH /estimates/{id}` only in Draft or ChangesRequested (else 409 INVALID_STATE); recompute and store premium and version. ChangesRequested goes back to Draft on edit; the review note stays readable.
4. `POST /estimates/{id}/duplicate` copies the inputs into a new Draft with the current formula.
5. `POST /estimates/{id}/send`: Draft or ChangesRequested to Sent with `sentAt`; a waiting client gets 409 NO_AGENT_ASSIGNED. Recompute on send.
6. Export the premium function and the DTO mappers (client and staff) for T037, T038 and the dashboard.
Done when:
- [x] Every vector in `packages/contracts/test-vectors/premium.json` matches preview and save.
- [x] Out-of-range inputs give 400 with field messages.
- [x] Edit only in Draft or ChangesRequested; send for a waiting client returns NO_AGENT_ASSIGNED while saving still works.
- [x] A client never sees another client's estimate; the authorization matrix test passes.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `services/core-api/src/modules/estimates/`: `premium.ts` (formula v1 in integer centavos, round half up; breakdown `base`, `ageAdjustment`, `termAdjustment`, `monthlyPremium` that add up exactly; no discount line), `service.ts` (create, list, get, edit, duplicate, send; premium recomputed and stored with the formula version on save, edit and send; status-guarded updates; exported DTO mappers for client and staff and `priced()` for T037), `routes.ts` (contract routes, Client only; invalid inputs answer 400 VALIDATION with `fields`, one message per field).
- Seeded estimates stored `{base, adjustments, total}`; the mapper serves the contract breakdown for those rows by recomputing from the stored inputs.
- Edit of a ChangesRequested estimate moves it back to Draft and keeps the review note.
- Checks: `npx vitest run` in services/core-api (10 files, 81 tests; 10 new, including all premium vectors) and `npx tsc --noEmit -p .`.
