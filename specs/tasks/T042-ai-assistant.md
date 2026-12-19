# T042 AI assistant: provider, knowledge base, output filter, rate limit, routes
Status: Done (PR pending review). Built by Claude Dec 19, 2026.
Phase: 5
Tier: T2          Agent: Forge
Stories: E1             Needs: T032, T033
Branch: agent/T042-ai-assistant
Specs to read: 02 E1; 03 section 10; 04 ai_conversations, ai_messages; contract tag AI
Owns:
- `services/core-api/src/modules/ai/**` (except `handoff.ts`, which is T043)
- `services/core-api/knowledge/**`
- `services/core-api/test/ai/**`
Do not touch: anything else, especially other modules, `services/core-api/prisma/**`, other services, apps/**
- openapi.yaml, any prisma/schema.prisma, docs/**, specs/** (except this task file's Status, Questions and Handoff)
Steps:
1. `AiProvider` with one method `reply(history, knowledge)`; `GeminiProvider` (REST, key from `GEMINI_API_KEY`, model from `GEMINI_MODEL`); `FakeAiProvider` with canned answers. No key or a placeholder key means the fake one.
2. Knowledge base: markdown FAQ files in `services/core-api/knowledge/`; keyword retrieval; only retrieved passages go into the prompt. The bot never gets the client's policy, estimate or claim data.
3. System prompt rules from 03 section 10. Output filter: a peso figure not in the knowledge base, or claim approval language, is replaced with "I can't help with that, but your agent can." (`refused`).
4. Fallback: provider down or rate-limited answers from the knowledge base by keyword (`source: fallback`); no match says it cannot help and offers the agent.
5. `GET /ai/conversation`, `POST /ai/conversation/messages` (1 to 1000 chars; 20 per client per hour, else 429 RATE_LIMITED), `DELETE /ai/conversation/messages` (deletes the client's rows). Client only.
6. "I don't know" answers count up `unknown_count`; two in a row set `handoffSuggested`; any other answer resets it.
Done when:
- [x] Tests with the fake provider: reply saved, private to the owner, clear works, 21st message in an hour is 429, filter replaces a peso figure and approval language, provider failure falls back, two unknowns suggest the handoff.
- [x] `npx vitest run` and `npx tsc --noEmit -p .` pass in services/core-api.
Questions: (agent writes here, sets Status to Blocked and stops if the spec is silent)
Handoff:
- `services/core-api/src/modules/ai/`: `knowledge.ts` (loads the FAQ markdown files, keyword retrieval), `provider.ts` (`AiProvider`, `GeminiProvider` over the Gemini REST API with the key in the `x-goog-api-key` header from `GEMINI_API_KEY` and the model from `GEMINI_MODEL`, default `gemini-2.5-flash`; `FakeAiProvider`; `providerFromEnv` picks the fake one when the key is missing or still the `.env.example` placeholder), `filter.ts` (unknown peso figures and claim decision language become "I can't help with that, but your agent can."), `service.ts` (private chat, clear, 20 per hour, history of 10, fallback to the knowledge base when the provider fails, `unknown_count` for the handoff suggestion), `routes.ts`.
- `services/core-api/knowledge/`: 15 FAQ entries (AI-drafted; a person should check none gives legal or financial advice, as spec 03 section 10 asks).
- Not tried against the real Gemini API: no key yet. Check the model name is still offered when a key is added.
- Checks: `npx vitest run` in services/core-api and `npx tsc --noEmit -p .`; 10 new tests use the fake provider.
