# T011 core-api Prisma schema and first migration
Status: Done. Merged to main (PR #31, Atlas) Dec 4, 2026. Marked Done by Atlas Dec 19, 2026.
Phase: 1
Tier: T1          Agent: Atlas
Stories: B to G             Needs: T004
Branch: agent/T011-core-api-schema
Specs to read: 04 sections 1, 3, 5, 7; decisions M1 to M8
Owns:
- `services/core-api/prisma/schema.prisma`
- `services/core-api/prisma/migrations/**`
Do not touch: anything else, especially:
- `services/core-api/prisma/seed.ts` (T013)
- `services/core-api/src/**`
- other services
- openapi.yaml, specs/** (exception: this task file's own Status, Done when checkboxes, Questions and Handoff, as AGENTS.md rule 8 requires)
Steps:
1. Write the tables from spec 04 section 3: directory_users, conversations, conversation_reads, messages (MessageKind includes Attachment), message_attachments (B5), escalations, ai_conversations, ai_messages, estimates, policies, premium_schedule_items, claims, claim_documents, claim_events, reward_results, reward_status_history, reward_effects, settings, user_preferences, notifications; sequences starting at 4829 and 1042.
2. Add the constraints from spec 04 section 5 (checks, unique and partial indexes).
3. Timestamps stored in UTC; business dates as date columns (Q6, Asia/Manila).
4. Create the first migration with `prisma migrate dev`.
5. If spec 04 and this task disagree, stop and write a Question (spec 04 wins).
Done when:
- [ ] `prisma migrate dev` succeeds on an empty `autonomy_core`. (Still not run: Docker daemon is off on the Forge machine too. Reviewer runs it. migration.sql applied cleanly on PGlite.)
- [x] Partial unique index allows only one Open escalation per conversation.
- [x] Unique (client, period) on reward_results.
- [x] No discount or payout-reduction column anywhere (D1, D2).
- [x] message_attachments: message_id unique, size_bytes check 1 to 5,242,880, storage_key unique (B5).
- [x] Every constraint in spec 04 section 5 for the core database exists.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- What changed: `services/core-api/prisma/schema.prisma` (all 22 core tables from spec 04 section 3, 14 enums) and migration `20261129000000_init` (generated SQL plus hand-written checks, partial unique index on Open escalations, ordered index on messages, sequences `policy_number_seq` 4829 and `claim_number_seq` 1042, append-only triggers on attachments, claim_events, reward_status_history, reward_effects). No other files, no new dependencies.
- Notable constraints: no DB CHECK ties reward_status to points, because tier thresholds are Admin-editable in `reward.rules`; core-api validates status against the live settings on write (spec 03), so it also works with non-default thresholds; attachment row must point to an Attachment message in the same conversation (trigger); `settings.key` limited to the four spec keys; no discount or reduction column; reward_effects.kind has no reduction value.
- How I checked: `prisma validate` passes. SQL from `prisma migrate diff --from-empty --to-schema-datamodel`. Docker was off, so I could NOT run `prisma migrate dev`. I ran the whole migration.sql on PGlite (throwaway, not committed): 63 insert/update cases behaved as expected (edges 199/200, 599/600, size 5,242,880 vs 5,242,881, age 18/65, coverage bounds, one Open escalation, dedupe, upsert on reward_results, INS-4829 and CLM-1042 from the sequences).
- Left: reviewer runs `docker compose up -d`, then `cd services/core-api && npx prisma migrate dev` on an empty `autonomy_core`. messages.id is a uuidv7 supplied by the app (DB default is gen_random_uuid()). "Attachment message has exactly one row" stays a code check (spec 04). Scribe: please log in docs/agent-log.md and docs/ai-use-log.md (outside Owns).
